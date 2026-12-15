//! The native application menu. The window sends the whole menu as a resolved
//! tree (labels, shortcuts, enabled and checked states) built from the shared
//! definition in `shared/menu.ts`. When only states change, the existing items
//! are updated in place; the menu is rebuilt only when its structure changes
//! (for example when the Open Recent list changes).

use serde::Deserialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Runtime};

#[derive(Deserialize, Debug, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum MenuSpec {
    Separator,
    Command {
        id: String,
        label: String,
        accelerator: Option<String>,
        enabled: bool,
        checked: Option<bool>,
    },
    Role {
        role: String,
        label: String,
    },
    Submenu {
        label: String,
        items: Vec<MenuSpec>,
    },
}

/// Menu id of the Quit item; handled in Rust so unsaved changes are checked first.
pub const QUIT_ID: &str = "app.quit";

#[derive(Default)]
pub struct MenuCache(Mutex<Option<Installed>>);

struct Installed {
    structure: String,
    commands: HashMap<String, MenuItemKind<tauri::Wry>>,
}

/// The tree without states, used to decide between update and rebuild.
fn structure_key(items: &[MenuSpec]) -> String {
    fn walk(items: &[MenuSpec], out: &mut String) {
        for item in items {
            match item {
                MenuSpec::Separator => out.push('|'),
                MenuSpec::Command { id, accelerator, checked, .. } => {
                    out.push_str(&format!("c:{id}:{}:{};", accelerator.as_deref().unwrap_or(""), checked.is_some()));
                }
                MenuSpec::Role { role, label } => out.push_str(&format!("r:{role}:{label};")),
                MenuSpec::Submenu { label, items } => {
                    out.push_str(&format!("s:{label}["));
                    walk(items, out);
                    out.push(']');
                }
            }
        }
    }
    let mut out = String::new();
    walk(items, &mut out);
    out
}

pub fn install(app: &AppHandle, cache: &MenuCache, spec: &[MenuSpec]) -> tauri::Result<()> {
    let structure = structure_key(spec);
    let mut guard = cache.0.lock().unwrap_or_else(|p| p.into_inner());
    if let Some(installed) = guard.as_ref().filter(|i| i.structure == structure) {
        update_states(spec, &installed.commands)?;
        return Ok(());
    }
    let mut commands = HashMap::new();
    let mut top: Vec<Box<dyn IsMenuItem<tauri::Wry>>> = Vec::new();
    for item in spec {
        if let Some(built) = build(app, item, &mut commands)? {
            top.push(built);
        }
    }
    let refs: Vec<&dyn IsMenuItem<tauri::Wry>> = top.iter().map(|b| b.as_ref()).collect();
    let menu = Menu::with_items(app, &refs)?;
    app.set_menu(menu)?;
    *guard = Some(Installed { structure, commands });
    Ok(())
}

fn update_states(spec: &[MenuSpec], commands: &HashMap<String, MenuItemKind<tauri::Wry>>) -> tauri::Result<()> {
    for item in spec {
        match item {
            MenuSpec::Submenu { items, .. } => update_states(items, commands)?,
            MenuSpec::Command { id, label, enabled, checked, .. } => match commands.get(id) {
                Some(MenuItemKind::MenuItem(m)) => {
                    if m.is_enabled()? != *enabled {
                        m.set_enabled(*enabled)?;
                    }
                    if m.text()? != *label {
                        m.set_text(label)?;
                    }
                }
                Some(MenuItemKind::Check(m)) => {
                    if m.is_enabled()? != *enabled {
                        m.set_enabled(*enabled)?;
                    }
                    let want = checked.unwrap_or(false);
                    if m.is_checked()? != want {
                        m.set_checked(want)?;
                    }
                }
                _ => {}
            },
            _ => {}
        }
    }
    Ok(())
}

fn build<R: Runtime>(
    app: &AppHandle<R>,
    item: &MenuSpec,
    commands: &mut HashMap<String, MenuItemKind<R>>,
) -> tauri::Result<Option<Box<dyn IsMenuItem<R>>>> {
    Ok(Some(match item {
        MenuSpec::Separator => Box::new(PredefinedMenuItem::separator(app)?),
        MenuSpec::Command { id, label, accelerator, enabled, checked } => {
            if let Some(checked) = checked {
                let m = CheckMenuItem::with_id(app, id, label, *enabled, *checked, accelerator.as_deref())
                    .or_else(|_| CheckMenuItem::with_id(app, id, label, *enabled, *checked, None::<&str>))?;
                commands.insert(id.clone(), MenuItemKind::Check(m.clone()));
                Box::new(m)
            } else {
                // An accelerator the OS cannot register is dropped rather than losing the item.
                let m = MenuItem::with_id(app, id, label, *enabled, accelerator.as_deref())
                    .or_else(|_| MenuItem::with_id(app, id, label, *enabled, None::<&str>))?;
                commands.insert(id.clone(), MenuItemKind::MenuItem(m.clone()));
                Box::new(m)
            }
        }
        MenuSpec::Role { role, label } => match role.as_str() {
            "services" => Box::new(PredefinedMenuItem::services(app, Some(label))?),
            "hide" => Box::new(PredefinedMenuItem::hide(app, Some(label))?),
            "hideOthers" => Box::new(PredefinedMenuItem::hide_others(app, Some(label))?),
            "unhide" => Box::new(PredefinedMenuItem::show_all(app, Some(label))?),
            "minimize" => Box::new(PredefinedMenuItem::minimize(app, Some(label))?),
            "zoom" => Box::new(PredefinedMenuItem::maximize(app, Some(label))?),
            "togglefullscreen" => Box::new(PredefinedMenuItem::fullscreen(app, Some(label))?),
            "quit" => Box::new(MenuItem::with_id(app, QUIT_ID, label, true, Some("CmdOrCtrl+Q"))?),
            // Roles without a native equivalent here (developer tools, reload) are left out.
            _ => return Ok(None),
        },
        MenuSpec::Submenu { label, items } => {
            let mut children: Vec<Box<dyn IsMenuItem<R>>> = Vec::new();
            for child in items {
                if let Some(built) = build(app, child, commands)? {
                    children.push(built);
                }
            }
            let refs: Vec<&dyn IsMenuItem<R>> = children.iter().map(|b| b.as_ref()).collect();
            Box::new(Submenu::with_items(app, label, true, &refs)?)
        }
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cmd(id: &str, enabled: bool, checked: Option<bool>) -> MenuSpec {
        MenuSpec::Command { id: id.into(), label: id.into(), accelerator: None, enabled, checked }
    }

    #[test]
    fn states_do_not_change_the_structure() {
        let a = vec![MenuSpec::Submenu { label: "File".into(), items: vec![cmd("file.save", true, None), cmd("grid", true, Some(true))] }];
        let b = vec![MenuSpec::Submenu { label: "File".into(), items: vec![cmd("file.save", false, None), cmd("grid", false, Some(false))] }];
        assert_eq!(structure_key(&a), structure_key(&b));
        let c = vec![MenuSpec::Submenu { label: "File".into(), items: vec![cmd("file.save", true, None), MenuSpec::Separator] }];
        assert_ne!(structure_key(&a), structure_key(&c));
    }

    #[test]
    fn parses_the_window_format() {
        let json = r#"[{"kind":"submenu","label":"Edit","items":[
            {"kind":"command","id":"edit.undo","label":"Undo Move","accelerator":"CmdOrCtrl+Z","enabled":true},
            {"kind":"separator"},
            {"kind":"role","role":"hide","label":"Hide GroundUML"},
            {"kind":"command","id":"view.grid","label":"Grid","enabled":true,"checked":false}]}]"#;
        let spec: Vec<MenuSpec> = serde_json::from_str(json).unwrap();
        assert!(matches!(&spec[0], MenuSpec::Submenu { items, .. } if items.len() == 4));
    }
}

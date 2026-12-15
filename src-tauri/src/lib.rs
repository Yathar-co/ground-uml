//! GroundUML desktop shell (Rust / Tauri).
//!
//! The editor itself runs in the system web view (WebKit on macOS and Linux,
//! WebView2 on Windows). This crate owns everything native: the window and its
//! close prompt, the application menu, file dialogs and file access, atomic
//! saves, recent files, crash recovery, PDF export, the clipboard for text
//! fields, and the log file.

mod files;
mod log;
mod menu;
mod pdf;

use base64::Engine;
use files::{Grants, OpenedFile, RecoveryData};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// Events sent to the window.
mod event {
    pub const COMMAND: &str = "grounduml://command";
    pub const OPEN_PATH: &str = "grounduml://open-path";
    pub const CLOSE_REQUESTED: &str = "grounduml://close-requested";
}

struct AppState {
    data_dir: PathBuf,
    grants: Grants,
    menu: menu::MenuCache,
    edited: AtomicBool,
    force_close: AtomicBool,
    pending_quit: AtomicBool,
    /// Files to open that arrived before the window could receive them.
    pending_open: Mutex<Vec<String>>,
    ready: AtomicBool,
}

impl AppState {
    fn recent_file(&self) -> PathBuf {
        self.data_dir.join("recent.json")
    }
    fn recovery_file(&self) -> PathBuf {
        self.data_dir.join("recovery").join("autosave.json")
    }
}

#[derive(Deserialize)]
struct FileFilter {
    name: String,
    extensions: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveRequest {
    path: Option<String>,
    default_name: String,
    filters: Vec<FileFilter>,
    content: String,
    base64: Option<bool>,
    remember: Option<bool>,
}

#[derive(Serialize)]
struct SaveResult {
    path: String,
}

#[derive(Serialize)]
struct AppInfo {
    name: String,
    version: String,
    platform: String,
    arch: String,
    versions: Versions,
}

#[derive(Serialize)]
struct Versions {
    tauri: String,
    webview: String,
}

type CmdResult<T> = Result<T, String>;

fn checked_filters(filters: &[FileFilter]) -> CmdResult<()> {
    let ok = filters.len() < 20
        && filters.iter().all(|f| f.name.len() <= 200 && f.extensions.iter().all(|x| x.len() <= 20 && x.chars().all(|c| c.is_ascii_alphanumeric())));
    ok.then_some(()).ok_or_else(|| "Invalid request.".into())
}

fn documents_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().document_dir().ok()
}

/// Only a bare file name is used as the suggested name in a Save dialog.
fn base_name(name: &str) -> String {
    Path::new(name).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "Untitled".into())
}

fn choose_save_path(app: &AppHandle, default_name: &str, filters: &[FileFilter]) -> Option<PathBuf> {
    let mut dialog = app.dialog().file().set_file_name(base_name(default_name));
    if let Some(dir) = documents_dir(app) {
        dialog = dialog.set_directory(dir);
    }
    if let Some(win) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&win);
    }
    for f in filters {
        let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
        dialog = dialog.add_filter(&f.name, &exts);
    }
    dialog.blocking_save_file().and_then(|p| p.into_path().ok())
}

fn remember(state: &AppState, path: &Path) {
    state.grants.grant(path);
    files::remember_recent(&state.recent_file(), &path.to_string_lossy());
}

// ---- Commands --------------------------------------------------------------------

/// The window has drawn its first frame: show it (it starts hidden to avoid a blank flash).
#[tauri::command]
fn app_ready(app: AppHandle, state: State<AppState>) {
    state.ready.store(true, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.set_focus();
    }
    log::info("window ready");
}

#[tauri::command]
fn take_pending_opens(state: State<AppState>) -> Vec<String> {
    std::mem::take(&mut *state.pending_open.lock().unwrap_or_else(|p| p.into_inner()))
}

#[tauri::command]
fn set_menu(app: AppHandle, state: State<AppState>, spec: Vec<menu::MenuSpec>) -> CmdResult<()> {
    menu::install(&app, &state.menu, &spec).map_err(|e| {
        log::error(&format!("menu: {e}"));
        e.to_string()
    })
}

#[tauri::command]
fn set_document_edited(state: State<AppState>, edited: bool) {
    state.edited.store(edited, Ordering::SeqCst);
}

/// The window answered the unsaved-changes prompt with Save or Don't Save.
#[tauri::command]
fn confirm_close(app: AppHandle, state: State<AppState>) {
    state.force_close.store(true, Ordering::SeqCst);
    if state.pending_quit.load(Ordering::SeqCst) {
        app.exit(0);
    } else if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    }
}

/// The prompt was cancelled: a pending quit is called off.
#[tauri::command]
fn cancel_close(state: State<AppState>) {
    state.pending_quit.store(false, Ordering::SeqCst);
}

#[tauri::command]
fn clipboard_read(app: AppHandle) -> String {
    app.clipboard().read_text().unwrap_or_default()
}

#[tauri::command]
fn clipboard_write(app: AppHandle, text: String) -> CmdResult<()> {
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}

#[tauri::command]
fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        name: "GroundUML".into(),
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS.into(),
        arch: std::env::consts::ARCH.into(),
        versions: Versions { tauri: tauri::VERSION.into(), webview: tauri::webview_version().unwrap_or_default() },
    }
}

#[tauri::command]
async fn open_file(app: AppHandle, state: State<'_, AppState>, filters: Vec<FileFilter>, title: Option<String>) -> CmdResult<Option<OpenedFile>> {
    checked_filters(&filters)?;
    let mut dialog = app.dialog().file();
    if let Some(t) = title.filter(|t| t.len() <= 200) {
        dialog = dialog.set_title(t);
    }
    if let Some(win) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&win);
    }
    for f in &filters {
        let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
        dialog = dialog.add_filter(&f.name, &exts);
    }
    let Some(path) = dialog.blocking_pick_file().and_then(|p| p.into_path().ok()) else { return Ok(None) };
    let file = files::read_text(&path)?;
    remember(&state, &path);
    log::info(&format!("opened {}", path.display()));
    Ok(Some(file))
}

#[tauri::command]
async fn read_file(state: State<'_, AppState>, path: String) -> CmdResult<OpenedFile> {
    let p = PathBuf::from(&path);
    if !state.grants.is_granted(&p) {
        log::warn(&format!("refused to read {path}"));
        return Err("GroundUML can only open files you chose.".into());
    }
    let file = files::read_text(&p)?;
    remember(&state, &p);
    log::info(&format!("opened {path}"));
    Ok(file)
}

#[tauri::command]
async fn save_file(app: AppHandle, state: State<'_, AppState>, req: SaveRequest) -> CmdResult<Option<SaveResult>> {
    checked_filters(&req.filters)?;
    if req.content.len() > files::MAX_CONTENT || req.default_name.len() > 260 {
        return Err("Invalid request.".into());
    }
    let target = match &req.path {
        Some(p) => {
            let p = PathBuf::from(p);
            if !state.grants.is_granted(&p) {
                log::warn(&format!("refused to write {}", p.display()));
                return Err("GroundUML can only save to files you chose.".into());
            }
            p
        }
        None => match choose_save_path(&app, &req.default_name, &req.filters) {
            Some(p) => p,
            None => return Ok(None),
        },
    };
    state.grants.grant(&target);
    let bytes = if req.base64.unwrap_or(false) {
        base64::engine::general_purpose::STANDARD.decode(req.content.as_bytes()).map_err(|_| "Invalid request.".to_string())?
    } else {
        req.content.into_bytes()
    };
    files::write_atomic(&target, &bytes).inspect_err(|e| log::error(&format!("save failed: {e}")))?;
    if req.remember.unwrap_or(false) {
        remember(&state, &target);
    }
    log::info(&format!("saved {}", target.display()));
    Ok(Some(SaveResult { path: target.to_string_lossy().into_owned() }))
}

#[tauri::command]
async fn export_pdf(app: AppHandle, state: State<'_, AppState>, svg: String, default_name: String) -> CmdResult<Option<SaveResult>> {
    if svg.len() > files::MAX_CONTENT {
        return Err("Invalid request.".into());
    }
    let filters = [FileFilter { name: "PDF Document".into(), extensions: vec!["pdf".into()] }];
    let Some(target) = choose_save_path(&app, &default_name, &filters) else { return Ok(None) };
    state.grants.grant(&target);
    let pdf = pdf::svg_to_pdf(&svg).inspect_err(|e| log::error(e))?;
    files::write_atomic(&target, &pdf)?;
    log::info(&format!("exported {}", target.display()));
    Ok(Some(SaveResult { path: target.to_string_lossy().into_owned() }))
}

#[tauri::command]
fn recent(state: State<AppState>) -> Vec<String> {
    let list: Vec<String> = files::read_recent(&state.recent_file()).into_iter().filter(|p| Path::new(p).exists()).collect();
    for p in &list {
        state.grants.grant(Path::new(p));
    }
    list
}

#[tauri::command]
fn clear_recent(state: State<AppState>) {
    files::write_recent(&state.recent_file(), &[]);
}

#[tauri::command]
async fn recovery_write(state: State<'_, AppState>, data: RecoveryData) -> CmdResult<()> {
    if data.content.len() > files::MAX_CONTENT || data.name.len() > 500 {
        return Err("Invalid request.".into());
    }
    files::write_recovery(&state.recovery_file(), &data)
}

#[tauri::command]
fn recovery_read(state: State<AppState>) -> Option<RecoveryData> {
    let data = files::read_recovery(&state.recovery_file())?;
    if let Some(p) = &data.file_path {
        state.grants.grant(Path::new(p));
    }
    Some(data)
}

#[tauri::command]
fn recovery_clear(state: State<AppState>) {
    let _ = std::fs::remove_file(state.recovery_file());
}

#[tauri::command]
fn write_log(level: String, message: String) {
    let message: String = message.chars().take(20_000).collect();
    log::write(log::Level::parse(&level), &format!("[window] {message}"));
}

#[tauri::command]
fn show_logs(app: AppHandle) -> CmdResult<()> {
    let dir = log::dir().ok_or("No log folder.")?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    app.opener().open_path(dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

// ---- Lifecycle -------------------------------------------------------------------

/// `.mdj` paths among command-line arguments.
fn mdj_args(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|a| a.to_ascii_lowercase().ends_with(".mdj"))
        .map(|a| files::normalize(&cwd.join(a)))
        .filter(|p| p.exists())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// Opens a file chosen through the OS: in the window if it is ready, otherwise once it is.
fn open_from_os(app: &AppHandle, path: String) {
    let state = app.state::<AppState>();
    state.grants.grant(Path::new(&path));
    if state.ready.load(Ordering::SeqCst) {
        let _ = app.emit_to("main", event::OPEN_PATH, path);
    } else {
        state.pending_open.lock().unwrap_or_else(|p| p.into_inner()).push(path);
    }
}

/// Close or quit: ask the window about unsaved changes first.
fn request_close(app: &AppHandle, quitting: bool) -> bool {
    let state = app.state::<AppState>();
    if state.edited.load(Ordering::SeqCst) && !state.force_close.load(Ordering::SeqCst) {
        state.pending_quit.store(quitting, Ordering::SeqCst);
        let _ = app.emit_to("main", event::CLOSE_REQUESTED, ());
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.set_focus();
        }
        return false;
    }
    true
}

fn data_dir(app: &AppHandle) -> PathBuf {
    // Automated tests run against a throwaway profile.
    std::env::var_os("GROUNDUML_USER_DATA")
        .map(PathBuf::from)
        .or_else(|| app.path().app_data_dir().ok())
        .unwrap_or_else(|| std::env::temp_dir().join("GroundUML"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    std::panic::set_hook(Box::new(|info| log::error(&format!("panic: {info}"))));

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
            for path in mdj_args(args, Path::new(&cwd)) {
                open_from_os(app, path);
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = data_dir(&handle);
            log::init(dir.join("logs"));
            log::info(&format!(
                "GroundUML {} starting ({}-{}, web view {})",
                handle.package_info().version,
                std::env::consts::OS,
                std::env::consts::ARCH,
                tauri::webview_version().unwrap_or_default()
            ));
            let cwd = std::env::current_dir().unwrap_or_default();
            let initial = mdj_args(std::env::args(), &cwd);
            let grants = Grants::default();
            for p in &initial {
                grants.grant(Path::new(p));
            }
            app.manage(AppState {
                data_dir: dir,
                grants,
                menu: menu::MenuCache::default(),
                edited: AtomicBool::new(false),
                force_close: AtomicBool::new(false),
                pending_quit: AtomicBool::new(false),
                pending_open: Mutex::new(initial),
                ready: AtomicBool::new(false),
            });
            // Show the window even if the page never reports ready, so a broken
            // page is visible (with its error screen) rather than invisible.
            let fallback = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(5));
                if let Some(win) = fallback.get_webview_window("main") {
                    if !win.is_visible().unwrap_or(true) {
                        log::warn("window did not report ready; showing it anyway");
                        let _ = win.show();
                    }
                }
            });
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == menu::QUIT_ID {
                if request_close(app, true) {
                    app.exit(0);
                }
            } else {
                let _ = app.emit_to("main", event::COMMAND, id);
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !request_close(window.app_handle(), false) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_ready,
            take_pending_opens,
            set_menu,
            set_document_edited,
            confirm_close,
            cancel_close,
            clipboard_read,
            clipboard_write,
            app_info,
            open_file,
            read_file,
            save_file,
            export_pdf,
            recent,
            clear_recent,
            recovery_write,
            recovery_read,
            recovery_clear,
            write_log,
            show_logs,
        ])
        .build(tauri::generate_context!())
        .unwrap_or_else(|e| {
            log::error(&format!("could not start: {e}"));
            std::process::exit(1);
        });

    app.run(|app, event| match event {
        // macOS: files opened from Finder or dropped on the Dock icon.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        RunEvent::Opened { urls } => {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    open_from_os(app, path.to_string_lossy().into_owned());
                }
            }
        }
        RunEvent::ExitRequested { api, code, .. } => {
            // An exit the app did not ask for itself (Dock ▸ Quit, logging out).
            if code.is_none() && !request_close(app, true) {
                api.prevent_exit();
            }
        }
        RunEvent::Exit => log::info("exiting"),
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_mdj_arguments() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.mdj"), "{}").unwrap();
        std::fs::write(dir.path().join("b.txt"), "{}").unwrap();
        let args = ["grounduml", "a.mdj", "b.txt", "missing.mdj", "--flag"].map(String::from);
        let found = mdj_args(args, dir.path());
        assert_eq!(found.len(), 1);
        assert!(found[0].ends_with("a.mdj"));
    }

    #[test]
    fn save_dialog_suggests_only_a_file_name() {
        assert_eq!(base_name("../../etc/passwd"), "passwd");
        assert_eq!(base_name("Shop.mdj"), "Shop.mdj");
    }

    #[test]
    fn rejects_odd_filters() {
        let ok = [FileFilter { name: "Model".into(), extensions: vec!["mdj".into()] }];
        assert!(checked_filters(&ok).is_ok());
        let bad = [FileFilter { name: "x".into(), extensions: vec!["*/../".into()] }];
        assert!(checked_filters(&bad).is_err());
    }
}

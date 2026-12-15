//! File access for the editor window.
//!
//! The window may only read or overwrite files the user chose: through an
//! Open/Save dialog, Open Recent, the OS (Finder, Explorer, command line) or the
//! recovery file. A compromised page cannot reach arbitrary paths.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Largest file GroundUML will open; protects against picking a huge unrelated file.
pub const MAX_OPEN_BYTES: u64 = 200 * 1024 * 1024;
/// Largest document or export the window may ask to write.
pub const MAX_CONTENT: usize = 512 * 1024 * 1024;
pub const MAX_RECENT: usize = 10;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct OpenedFile {
    pub path: String,
    pub content: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryData {
    pub content: String,
    pub file_path: Option<String>,
    pub saved_at: f64,
    pub name: String,
}

/// Paths the user has chosen during this session.
#[derive(Default)]
pub struct Grants(Mutex<HashSet<PathBuf>>);

impl Grants {
    pub fn grant(&self, path: &Path) {
        if let Ok(mut set) = self.0.lock() {
            set.insert(normalize(path));
        }
    }
    pub fn is_granted(&self, path: &Path) -> bool {
        self.0.lock().map(|s| s.contains(&normalize(path))).unwrap_or(false)
    }
}

/// An absolute, `..`-free form of a path (without touching the disk, so it
/// also works for files that do not exist yet).
pub fn normalize(path: &Path) -> PathBuf {
    let abs = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    let mut out = PathBuf::new();
    for c in abs.components() {
        match c {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            other => out.push(other),
        }
    }
    out
}

pub fn read_text(path: &Path) -> Result<OpenedFile, String> {
    let meta = fs::metadata(path).map_err(|e| describe(path, e))?;
    if meta.len() > MAX_OPEN_BYTES {
        return Err(format!("The file is too large to open ({} MB).", meta.len() / 1_048_576));
    }
    let bytes = fs::read(path).map_err(|e| describe(path, e))?;
    let content = String::from_utf8(bytes).map_err(|_| "The file is not a text file.".to_string())?;
    Ok(OpenedFile { path: path.to_string_lossy().into_owned(), content })
}

/// Writes via a temporary file in the same folder and a rename, so a crash or
/// full disk never leaves a half-written file in place of the original.
pub fn write_atomic(path: &Path, data: &[u8]) -> Result<(), String> {
    let dir = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "file".into());
    let tmp = dir.join(format!(".{name}.{}.tmp", std::process::id()));
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
        fs::rename(&tmp, path)
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&tmp);
        return Err(describe(path, e));
    }
    Ok(())
}

fn describe(path: &Path, e: std::io::Error) -> String {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    match e.kind() {
        std::io::ErrorKind::NotFound => format!("{name} was not found."),
        std::io::ErrorKind::PermissionDenied => format!("You do not have permission to access {name}."),
        _ => format!("{name}: {e}"),
    }
}

// ---- Recent files -------------------------------------------------------------

pub fn read_recent(file: &Path) -> Vec<String> {
    fs::read_to_string(file)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<serde_json::Value>>(&s).ok())
        .map(|list| list.into_iter().filter_map(|v| v.as_str().map(str::to_owned)).take(MAX_RECENT).collect())
        .unwrap_or_default()
}

pub fn write_recent(file: &Path, list: &[String]) {
    let list: Vec<&String> = list.iter().take(MAX_RECENT).collect();
    if let Some(dir) = file.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(json) = serde_json::to_string(&list) {
        if let Err(e) = write_atomic(file, json.as_bytes()) {
            crate::log::warn(&format!("could not store recent files: {e}"));
        }
    }
}

/// Moves `path` to the top of the recent list.
pub fn remember_recent(file: &Path, path: &str) {
    let mut list = read_recent(file);
    list.retain(|p| p != path);
    list.insert(0, path.to_owned());
    write_recent(file, &list);
}

// ---- Recovery ------------------------------------------------------------------

pub fn write_recovery(file: &Path, data: &RecoveryData) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_vec(data).map_err(|e| e.to_string())?;
    write_atomic(file, &json)
}

pub fn read_recovery(file: &Path) -> Option<RecoveryData> {
    let text = fs::read_to_string(file).ok()?;
    serde_json::from_str(&text).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grants_match_normalized_paths() {
        let g = Grants::default();
        g.grant(Path::new("/tmp/a/../b/model.mdj"));
        assert!(g.is_granted(Path::new("/tmp/b/model.mdj")));
        assert!(g.is_granted(Path::new("/tmp/b/./model.mdj")));
        assert!(!g.is_granted(Path::new("/tmp/b/other.mdj")));
        assert!(!g.is_granted(Path::new("/etc/hosts")));
    }

    #[test]
    fn atomic_write_replaces_content_and_leaves_no_temp_files() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("p.mdj");
        write_atomic(&file, b"one").unwrap();
        write_atomic(&file, b"two").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "two");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn atomic_write_reports_missing_folders() {
        let dir = tempfile::tempdir().unwrap();
        let err = write_atomic(&dir.path().join("missing/p.mdj"), b"x").unwrap_err();
        assert!(err.contains("p.mdj"), "{err}");
    }

    #[test]
    fn reads_text_and_rejects_binary() {
        let dir = tempfile::tempdir().unwrap();
        let text = dir.path().join("t.mdj");
        fs::write(&text, "{\"_type\":\"Project\"}").unwrap();
        assert_eq!(read_text(&text).unwrap().content, "{\"_type\":\"Project\"}");
        let bin = dir.path().join("b.mdj");
        fs::write(&bin, [0xff, 0xfe, 0x00, 0xc3]).unwrap();
        assert!(read_text(&bin).is_err());
        assert!(read_text(&dir.path().join("none.mdj")).unwrap_err().contains("not found"));
    }

    #[test]
    fn recent_list_is_most_recent_first_without_duplicates() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("recent.json");
        assert!(read_recent(&file).is_empty());
        for p in ["a", "b", "a", "c"] {
            remember_recent(&file, p);
        }
        assert_eq!(read_recent(&file), vec!["c", "a", "b"]);
        for i in 0..20 {
            remember_recent(&file, &format!("f{i}"));
        }
        assert_eq!(read_recent(&file).len(), MAX_RECENT);
        fs::write(&file, "not json").unwrap();
        assert!(read_recent(&file).is_empty());
    }

    #[test]
    fn recovery_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("recovery/autosave.json");
        let data = RecoveryData { content: "{}".into(), file_path: Some("/x.mdj".into()), saved_at: 1.0, name: "X".into() };
        write_recovery(&file, &data).unwrap();
        assert_eq!(read_recovery(&file), Some(data));
        let json = fs::read_to_string(&file).unwrap();
        assert!(json.contains("\"filePath\"") && json.contains("\"savedAt\""), "{json}");
    }
}

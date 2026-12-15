//! Small file logger. Writes to `<data dir>/logs/main.log` and keeps one
//! rotated copy, so problems on users' machines can be diagnosed
//! (Help ▸ Show Log Files) without a debugger.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_BYTES: u64 = 1024 * 1024;

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();
static WRITE_LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Level {
    Info,
    Warn,
    Error,
}

impl Level {
    pub fn parse(s: &str) -> Level {
        match s {
            "error" => Level::Error,
            "warn" => Level::Warn,
            _ => Level::Info,
        }
    }
    fn as_str(self) -> &'static str {
        match self {
            Level::Info => "info",
            Level::Warn => "warn",
            Level::Error => "error",
        }
    }
}

/// Sets the folder that holds the log files. Called once at startup.
pub fn init(dir: PathBuf) {
    let _ = LOG_DIR.set(dir);
}

pub fn dir() -> Option<&'static Path> {
    LOG_DIR.get().map(PathBuf::as_path)
}

pub fn write(level: Level, message: &str) {
    let line = format!("{} [{}] {}\n", timestamp(), level.as_str(), message);
    if level == Level::Error {
        eprint!("{line}");
    } else {
        print!("{line}");
    }
    let Some(dir) = dir() else { return };
    let _guard = WRITE_LOCK.lock();
    // Logging must never take the app down, so every failure is ignored.
    let _ = (|| -> std::io::Result<()> {
        fs::create_dir_all(dir)?;
        let file = dir.join("main.log");
        if fs::metadata(&file).map(|m| m.len() > MAX_BYTES).unwrap_or(false) {
            fs::rename(&file, dir.join("main.log.1"))?;
        }
        OpenOptions::new().create(true).append(true).open(file)?.write_all(line.as_bytes())
    })();
}

pub fn info(message: &str) {
    write(Level::Info, message);
}
pub fn warn(message: &str) {
    write(Level::Warn, message);
}
pub fn error(message: &str) {
    write(Level::Error, message);
}

/// UTC time as `YYYY-MM-DDTHH:MM:SS.mmmZ`, without a date-time dependency.
fn timestamp() -> String {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = now.as_secs() as i64;
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60,
        now.subsec_millis()
    )
}

/// Days since 1970-01-01 to a calendar date (Howard Hinnant's algorithm).
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_days_to_dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(20_802), (2026, 12, 15));
        assert_eq!(civil_from_days(11_016), (2000, 2, 29));
    }

    #[test]
    fn parses_levels() {
        assert_eq!(Level::parse("error"), Level::Error);
        assert_eq!(Level::parse("warn"), Level::Warn);
        assert_eq!(Level::parse("anything"), Level::Info);
    }
}

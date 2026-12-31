//! Saved volumes that a person opens from outside the app, as by a double click. The system names them as the app is
//! started, or while it runs; the page takes them when it is ready for them.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_fs::FsExt;

/// As in `bundle.fileAssociations` of tauri.conf.json, and `VOLUME_FILE` in the page.
const VOLUME: &str = "ra-atr";

/// Those that the page has not taken yet.
#[derive(Default)]
pub struct Opening(Mutex<Vec<PathBuf>>);

impl Opening {
    fn waiting(&self) -> MutexGuard<'_, Vec<PathBuf>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The page may read the volumes among these files, and is told that there are some.
pub fn hand_over(app: &AppHandle, files: impl IntoIterator<Item = PathBuf>) {
    let scope = app.fs_scope();
    let volumes: Vec<_> = files
        .into_iter()
        .filter(|file| is_volume(file) && scope.allow_file(file).is_ok())
        .collect();
    if volumes.is_empty() {
        return;
    }
    app.state::<Opening>().waiting().extend(volumes);
    // A page that is not there yet asks for them once it is.
    let _ = app.emit("opened", ());
}

/// The files that a start of the app was given, by its own name and what follows it. They may be named from the folder
/// that it was started in.
pub fn named(start: impl IntoIterator<Item = impl Into<PathBuf>>, folder: &Path) -> Vec<PathBuf> {
    let given = start.into_iter().skip(1);
    given.map(|file| folder.join(file.into())).collect()
}

/// Nothing else is opened so: whoever starts the app with another file's name does not let the page read that.
fn is_volume(file: &Path) -> bool {
    let is_named = file
        .extension()
        .is_some_and(|ending| ending.eq_ignore_ascii_case(VOLUME));
    is_named && file.is_file()
}

#[tauri::command]
pub fn take_opened(opening: State<'_, Opening>) -> Vec<PathBuf> {
    std::mem::take(&mut *opening.waiting())
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn finds_the_files_from_the_folder_of_the_start() {
        let folder = std::env::temp_dir();
        let elsewhere = folder.join("b.ra-atr");
        let start = [Path::new("ra-atr"), Path::new("a.ra-atr"), &elsewhere];
        assert_eq!(
            named(start, &folder),
            [folder.join("a.ra-atr"), elsewhere.clone()]
        );
        assert!(named(["ra-atr"], &folder).is_empty());
    }

    #[test]
    fn opens_saved_volumes_alone() {
        let folder = std::env::temp_dir().join(format!("ra-atr-opening-{}", std::process::id()));
        fs::create_dir_all(folder.join("folder.ra-atr")).unwrap();
        for name in ["a.ra-atr", "B.RA-ATR", "ra-atr", "c.txt"] {
            fs::write(folder.join(name), "").unwrap();
        }
        let is_volume = |name: &str| is_volume(&folder.join(name));
        assert!(is_volume("a.ra-atr") && is_volume("B.RA-ATR"));
        for name in ["ra-atr", "c.txt", "folder.ra-atr", "gone.ra-atr", "--help"] {
            assert!(!is_volume(name), "{name}");
        }
        fs::remove_dir_all(&folder).unwrap();
    }
}

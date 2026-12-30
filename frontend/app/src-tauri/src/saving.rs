//! Files that the person saves. A copy that lies there already stays whole until the new one is: that one is written
//! beside it, and takes its name at the end. The page never says where: the person does, in the computer's own dialog.
//! Afterwards the page can have one shown in its folder, by its number: it cannot name any other file.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::ipc::{InvokeBody, Request};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::reveal_item_in_dir;

/// Those that are being written, by the number that the page knows each by.
#[derive(Default)]
pub struct Saving(Mutex<Begun>);

#[derive(Default)]
struct Begun {
    last: u32,
    files: HashMap<u32, New>,
    /// Where those are that were saved since the page was loaded.
    saved: HashMap<u32, PathBuf>,
}

impl Saving {
    fn begun(&self) -> MutexGuard<'_, Begun> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The page that was writing them is gone, or the app ends: nothing is dropped by itself then. This waits for the
    /// piece that is being written.
    pub fn forget(&self) {
        let mut begun = self.begun();
        begun.files.clear();
        begun.saved.clear();
    }
}

/// A file that is not whole yet. What was written of it is removed when this goes out of scope before the end.
struct New {
    /// Where the person wants it.
    place: PathBuf,
    beside: PathBuf,
    /// Made with the first bytes: until then there is nothing to remove.
    file: Option<File>,
}

impl New {
    /// `id` keeps two apart that are saved to one place at the same time. The one that ends last stays.
    fn at(place: &Path, id: u32) -> Self {
        // A link stays one: what it leads to is written anew.
        let place = fs::canonicalize(place).unwrap_or_else(|_| place.to_owned());
        let mut beside = place.as_os_str().to_owned();
        beside.push(format!(".{}-{id}.ra-atr-saving", std::process::id()));
        Self {
            place,
            beside: beside.into(),
            file: None,
        }
    }

    fn file(&mut self) -> io::Result<&mut File> {
        if self.file.is_none() {
            let file = File::create_new(&self.beside)?;
            // Whoever could read the former copy can read this one, and nobody else: from the first byte on.
            #[cfg(unix)]
            if let Ok(former) = fs::metadata(&self.place) {
                let _ = file.set_permissions(former.permissions());
            }
            self.file = Some(file);
        }
        self.file.as_mut().ok_or_else(|| ErrorKind::NotFound.into())
    }

    fn add(&mut self, bytes: &[u8]) -> io::Result<()> {
        self.file()?.write_all(bytes)
    }

    /// Now it is whole, and on the disk also if the computer goes off at this moment. Where it is.
    fn end(mut self) -> io::Result<PathBuf> {
        self.file()?.sync_all()?;
        // Windows does not rename a file that is open.
        self.file = None;
        fs::rename(&self.beside, &self.place).inspect_err(|_| {
            let _ = fs::remove_file(&self.beside);
        })?;
        Ok(std::mem::take(&mut self.place))
    }
}

impl Drop for New {
    fn drop(&mut self) {
        if self.file.take().is_some() {
            let _ = fs::remove_file(&self.beside);
        }
    }
}

/// Asks the person where to: the number of the file, and its place. Nothing when they give it up.
#[tauri::command(async)]
pub fn save_begin(
    name: String,
    window: WebviewWindow,
    saving: State<'_, Saving>,
) -> Option<(u32, PathBuf)> {
    let place = ask(&window, name)?;
    Some((begin(&saving, &place), place))
}

fn ask(window: &WebviewWindow, name: String) -> Option<PathBuf> {
    // Nobody is there to answer a dialog when the app is tried (tools/desktop-trial): it says itself where to.
    #[cfg(feature = "trial")]
    if Path::new(&name).is_absolute() {
        return Some(name.into());
    }
    let dialog = window.dialog().file().set_parent(window);
    let chosen = dialog.set_file_name(name).blocking_save_file()?;
    chosen.into_path().ok()
}

fn begin(saving: &Saving, place: &Path) -> u32 {
    let mut begun = saving.begun();
    begun.last += 1;
    let id = begun.last;
    begun.files.insert(id, New::at(place, id));
    id
}

/// The next bytes of the file whose number is in the head of the request.
#[tauri::command(async)]
pub fn save_piece(request: Request<'_>, saving: State<'_, Saving>) -> Result<(), String> {
    let id = request
        .headers()
        .get("file")
        .and_then(|id| id.to_str().ok()?.parse().ok());
    let (Some(id), InvokeBody::Raw(bytes)) = (id, request.body()) else {
        return Err("no bytes of a file".into());
    };
    add(&saving, id, bytes).map_err(|error| error.to_string())
}

/// One that fails is given up: what there is of it goes.
fn add(saving: &Saving, id: u32, bytes: &[u8]) -> io::Result<()> {
    let mut begun = saving.begun();
    let new = begun.files.get_mut(&id).ok_or(ErrorKind::NotFound)?;
    let added = new.add(bytes);
    if added.is_err() {
        begun.files.remove(&id);
    }
    added
}

/// All of it was given: it takes its name. Without `is_whole` it is given up.
#[tauri::command(async)]
pub fn save_end(id: u32, is_whole: bool, saving: State<'_, Saving>) -> Result<(), String> {
    end(&saving, id, is_whole).map_err(|error| error.to_string())
}

fn end(saving: &Saving, id: u32, is_whole: bool) -> io::Result<()> {
    // Held until the file has its name, so that the app does not end in between.
    let mut begun = saving.begun();
    match begun.files.remove(&id) {
        Some(new) if is_whole => {
            let place = new.end()?;
            begun.saved.insert(id, place);
            Ok(())
        }
        None if is_whole => Err(ErrorKind::NotFound.into()),
        _ => Ok(()),
    }
}

/// Shows the file in its folder, in the computer's own file manager.
#[tauri::command(async)]
pub fn save_show(id: u32, saving: State<'_, Saving>) -> Result<(), String> {
    let place = saved(&saving, id).map_err(|error| error.to_string())?;
    reveal_item_in_dir(place).map_err(|error| error.to_string())
}

/// Where the file is that was saved under this number.
fn saved(saving: &Saving, id: u32) -> io::Result<PathBuf> {
    let place = saving.begun().saved.get(&id).cloned();
    place.ok_or_else(|| ErrorKind::NotFound.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of the test's own, which goes with it.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let name = format!("ra-atr-saving-{name}-{}", std::process::id());
            let folder = std::env::temp_dir().join(name);
            let _ = fs::remove_dir_all(&folder);
            fs::create_dir(&folder).unwrap();
            Self(folder)
        }

        fn names(&self) -> Vec<String> {
            let mut names: Vec<_> = fs::read_dir(&self.0)
                .unwrap()
                .map(|file| file.unwrap().file_name().into_string().unwrap())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn leaves_the_former_copy_whole_until_the_new_one_is() {
        let folder = Folder::new("whole");
        let place = folder.0.join("volume.ra-atr");
        fs::write(&place, "former").unwrap();
        let saving = Saving::default();
        let id = begin(&saving, &place);
        add(&saving, id, b"ne").unwrap();
        assert_eq!(fs::read(&place).unwrap(), b"former");
        add(&saving, id, b"w").unwrap();
        end(&saving, id, true).unwrap();
        assert_eq!(fs::read(&place).unwrap(), b"new");
        assert_eq!(folder.names(), ["volume.ra-atr"]);
        // It has ended.
        assert!(add(&saving, id, b"more").is_err());
        assert!(end(&saving, id, true).is_err());
    }

    #[test]
    fn knows_where_only_those_are_that_it_has_saved() {
        let folder = Folder::new("shown");
        let place = folder.0.join("a.txt");
        let saving = Saving::default();
        let (whole, given_up) = (begin(&saving, &place), begin(&saving, &folder.0.join("b")));
        assert!(saved(&saving, whole).is_err());
        end(&saving, whole, true).unwrap();
        end(&saving, given_up, false).unwrap();
        assert_eq!(saved(&saving, whole).unwrap(), place);
        assert!(saved(&saving, given_up).is_err());
        // The page that saved it is gone.
        saving.forget();
        assert!(saved(&saving, whole).is_err());
    }

    #[test]
    fn leaves_nothing_of_one_that_is_given_up() {
        let folder = Folder::new("given-up");
        let place = folder.0.join("a.txt");
        fs::write(&place, "former").unwrap();
        let saving = Saving::default();
        let (one, other) = (begin(&saving, &place), begin(&saving, &folder.0.join("b")));
        add(&saving, one, b"new").unwrap();
        add(&saving, other, b"new").unwrap();
        end(&saving, one, false).unwrap();
        assert_eq!(folder.names().len(), 2);
        saving.forget();
        // A piece that comes too late does not begin it anew.
        assert!(add(&saving, other, b"more").is_err());
        assert_eq!(folder.names(), ["a.txt"]);
        assert_eq!(fs::read(&place).unwrap(), b"former");
    }

    #[test]
    fn keeps_two_apart_that_are_saved_to_one_place() {
        let folder = Folder::new("two");
        let place = folder.0.join("volume.ra-atr");
        let saving = Saving::default();
        let (one, other) = (begin(&saving, &place), begin(&saving, &place));
        add(&saving, one, b"the first").unwrap();
        add(&saving, other, b"other").unwrap();
        add(&saving, one, b" one").unwrap();
        end(&saving, one, true).unwrap();
        assert_eq!(fs::read(&place).unwrap(), b"the first one");
        end(&saving, other, true).unwrap();
        assert_eq!(fs::read(&place).unwrap(), b"other");
        assert_eq!(folder.names(), ["volume.ra-atr"]);
    }

    #[test]
    fn leaves_nothing_where_it_cannot_take_the_name() {
        let folder = Folder::new("no-name");
        let place = folder.0.join("taken");
        fs::create_dir_all(place.join("within")).unwrap();
        let saving = Saving::default();
        let id = begin(&saving, &place);
        add(&saving, id, b"new").unwrap();
        assert!(end(&saving, id, true).is_err());
        assert_eq!(folder.names(), ["taken"]);
    }

    #[test]
    fn writes_a_file_with_nothing_in_it() {
        let folder = Folder::new("empty");
        let saving = Saving::default();
        let id = begin(&saving, &folder.0.join("a.txt"));
        end(&saving, id, true).unwrap();
        assert_eq!(fs::read(folder.0.join("a.txt")).unwrap(), b"");
    }

    #[cfg(unix)]
    #[test]
    fn keeps_a_link_and_who_may_read_it() {
        use std::os::unix::fs::{PermissionsExt, symlink};
        let folder = Folder::new("link");
        let (real, link) = (folder.0.join("real"), folder.0.join("link"));
        fs::write(&real, "former").unwrap();
        fs::set_permissions(&real, fs::Permissions::from_mode(0o600)).unwrap();
        symlink(&real, &link).unwrap();
        let saving = Saving::default();
        let id = begin(&saving, &link);
        add(&saving, id, b"new").unwrap();
        let beside = folder
            .names()
            .into_iter()
            .find(|name| name.ends_with("-saving"));
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&folder.0.join(beside.unwrap())), 0o600);
        end(&saving, id, true).unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert_eq!(fs::read(&real).unwrap(), b"new");
        assert_eq!(mode(&real), 0o600);
    }
}

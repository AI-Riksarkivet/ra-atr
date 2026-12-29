//! Files that the person saves. A copy that lies there already stays whole until the new one is: that one is written
//! beside it, and takes its name at the end. The page never says where: the person does, in the computer's own dialog.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::ipc::{InvokeBody, Request};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

/// Those that are being written, by the number that the page knows each by.
#[derive(Default)]
pub struct Saving(Mutex<Begun>);

#[derive(Default)]
struct Begun {
    last: u32,
    files: HashMap<u32, New>,
}

impl Saving {
    fn begun(&self) -> MutexGuard<'_, Begun> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The page that was writing them is gone.
    pub fn forget(&self) {
        self.begun().files.clear();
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
    fn at(place: &Path) -> Self {
        // A link stays one: what it leads to is written anew.
        let place = fs::canonicalize(place).unwrap_or_else(|_| place.to_owned());
        let mut beside = place.as_os_str().to_owned();
        beside.push(".ra-atr-saving");
        Self {
            place,
            beside: beside.into(),
            file: None,
        }
    }

    fn file(&mut self) -> io::Result<&mut File> {
        if self.file.is_none() {
            self.file = Some(File::create(&self.beside)?);
        }
        self.file.as_mut().ok_or_else(|| ErrorKind::NotFound.into())
    }

    fn add(&mut self, bytes: &[u8]) -> io::Result<()> {
        self.file()?.write_all(bytes)
    }

    /// Now it is whole, and on the disk also if the computer goes off at this moment.
    fn end(mut self) -> io::Result<()> {
        let former = fs::metadata(&self.place);
        let file = self.file()?;
        file.sync_all()?;
        // Whoever could read the former copy can read this one, and nobody else.
        if let Ok(former) = former {
            let _ = file.set_permissions(former.permissions());
        }
        // Windows does not rename a file that is open.
        self.file = None;
        fs::rename(&self.beside, &self.place).inspect_err(|_| {
            let _ = fs::remove_file(&self.beside);
        })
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
    begun.files.insert(id, New::at(place));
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
    let mut new = take(saving, id)?;
    new.add(bytes)?;
    saving.begun().files.insert(id, new);
    Ok(())
}

/// All of it was given: it takes its name. Without `is_whole` it is given up.
#[tauri::command(async)]
pub fn save_end(id: u32, is_whole: bool, saving: State<'_, Saving>) -> Result<(), String> {
    end(&saving, id, is_whole).map_err(|error| error.to_string())
}

fn end(saving: &Saving, id: u32, is_whole: bool) -> io::Result<()> {
    match take(saving, id) {
        Ok(new) if is_whole => new.end(),
        Err(error) if is_whole => Err(error),
        _ => Ok(()),
    }
}

/// The page gives one piece after the other, so that nobody else asks for it meanwhile.
fn take(saving: &Saving, id: u32) -> io::Result<New> {
    let new = saving.begun().files.remove(&id);
    new.ok_or_else(|| ErrorKind::NotFound.into())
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
    fn leaves_nothing_of_one_that_is_given_up() {
        let folder = Folder::new("given-up");
        let place = folder.0.join("a.txt");
        fs::write(&place, "former").unwrap();
        let saving = Saving::default();
        let (one, other) = (begin(&saving, &place), begin(&saving, &folder.0.join("b")));
        add(&saving, one, b"new").unwrap();
        add(&saving, other, b"new").unwrap();
        end(&saving, one, false).unwrap();
        assert_eq!(folder.names(), ["a.txt", "b.ra-atr-saving"]);
        saving.forget();
        assert_eq!(folder.names(), ["a.txt"]);
        assert_eq!(fs::read(&place).unwrap(), b"former");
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
        end(&saving, id, true).unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert_eq!(fs::read(&real).unwrap(), b"new");
        let mode = fs::metadata(&real).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}

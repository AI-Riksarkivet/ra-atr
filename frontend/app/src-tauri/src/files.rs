//! Files that the person has given to the app: chosen in the computer's own dialog, dropped on the window, or opened from
//! outside. The page may read these and no others, and change none. It may put a text beside one of them, never over a file
//! that is there. A folder may have thousands of them on a slow drive, so nothing here waits on the thread that draws the
//! window.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::thread;

use serde::Serialize;
use tauri::AppHandle;
use tauri::async_runtime::spawn_blocking;
use tauri::fs::Scope;
use tauri::ipc::Response;
use tauri_plugin_fs::FsExt;

/// So many sizes are asked for at a time: a drive in the network takes its time for each.
const AT_ONCE: usize = 16;
/// No more than so much is read at a time, in bytes, whatever the page asks for.
const MOST: u64 = 1 << 24;

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Given {
    files: Vec<Found>,
    /// The name of the folder, where one was given and nothing else.
    folder: Option<String>,
    /// What only leads elsewhere, by its name.
    links: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
struct Found {
    path: PathBuf,
    name: String,
    /// 0 for one that is not wanted, or gone by now.
    size: u64,
}

/// The files that lie there, and all that are in the folders. Only of those that end as one of `kinds` is the size
/// asked for.
#[tauri::command]
pub async fn files_at(
    paths: Vec<PathBuf>,
    kinds: Vec<String>,
    app: AppHandle,
) -> Result<Given, String> {
    away(app, move |scope| {
        for path in &paths {
            allowed(scope, path)?;
        }
        given(&paths, &kinds)
    })
    .await
}

/// So many bytes of a file from there on, and fewer only where it ends.
#[tauri::command]
pub async fn file_read(
    path: PathBuf,
    from: u64,
    length: u64,
    app: AppHandle,
) -> Result<Response, String> {
    away(app, move |scope| {
        allowed(scope, &path)?;
        read(&path, from, length)
    })
    .await
    .map(Response::new)
}

/// Puts a text beside a scan, by the name that it is to have there. Whether it did: a file that has the name stays as it
/// is.
#[tauri::command]
pub async fn text_beside(
    scan: PathBuf,
    name: String,
    text: String,
    app: AppHandle,
) -> Result<bool, String> {
    away(app, move |scope| {
        allowed(scope, &scan)?;
        put_beside(&scan, &name, &text)
    })
    .await
}

/// Does it on a thread that may wait for the drive.
async fn away<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&Scope) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    let done = spawn_blocking(move || work(&app.fs_scope())).await;
    done.map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

fn allowed(scope: &Scope, path: &Path) -> io::Result<()> {
    // One that is gone is not allowed either, and the page is to hear that it is gone.
    fs::metadata(path)?;
    if scope.is_allowed(path) {
        Ok(())
    } else {
        Err(ErrorKind::PermissionDenied.into())
    }
}

fn read(path: &Path, from: u64, length: u64) -> io::Result<Vec<u8>> {
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(from))?;
    let mut bytes = Vec::new();
    file.take(length.min(MOST)).read_to_end(&mut bytes)?;
    Ok(bytes)
}

/// What a text ends with. A file that a computer would run is none.
const TEXTS: [&str; 2] = ["txt", "xml"];

fn put_beside(scan: &Path, name: &str, text: &str) -> io::Result<bool> {
    let named = Path::new(name);
    // A name and no way to another folder; on Windows `a:b.txt` would lead into the file `a`.
    let is_name = named.file_name() == Some(named.as_os_str()) && !name.contains([':', '/', '\\']);
    let ending = named.extension().and_then(|it| it.to_str());
    if !is_name || !ending.is_some_and(|ending| TEXTS.contains(&ending)) {
        return Err(ErrorKind::InvalidInput.into());
    }
    let place = scan.with_file_name(name);
    let mut file = match File::create_new(&place) {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::AlreadyExists => return Ok(false),
        Err(error) => return Err(error),
    };
    let written = file
        .write_all(text.as_bytes())
        .and_then(|()| file.sync_all());
    if written.is_err() {
        // Half a text would be taken for the whole.
        drop(file);
        let _ = fs::remove_file(&place);
    }
    written.map(|()| true)
}

fn given(paths: &[PathBuf], kinds: &[String]) -> io::Result<Given> {
    let mut given = Given::default();
    let mut within = Vec::new();
    for path in paths {
        let about = fs::metadata(path)?;
        // The root of a drive has no name of its own.
        let name = path.file_name().unwrap_or(path.as_os_str());
        let name = name.to_string_lossy().into_owned();
        if about.is_dir() {
            look_into(path, &mut within, &mut given.links)?;
            given.folder = (paths.len() == 1).then_some(name);
        } else {
            given.files.push(Found {
                path: path.clone(),
                name,
                size: about.len(),
            });
        }
    }
    measure(&mut within, kinds);
    given.files.append(&mut within);
    Ok(given)
}

fn look_into(folder: &Path, files: &mut Vec<Found>, links: &mut Vec<String>) -> io::Result<()> {
    for each in fs::read_dir(folder)? {
        let each = each?;
        // The page could not name it.
        let Ok(name) = each.file_name().into_string() else {
            continue;
        };
        if is_left_there(&name) {
            continue;
        }
        let kind = each.file_type()?;
        if kind.is_dir() {
            look_into(&each.path(), files, links)?;
        } else if kind.is_symlink() {
            links.push(name);
        } else if kind.is_file() {
            files.push(Found {
                path: each.path(),
                name,
                size: 0,
            });
        }
    }
    Ok(())
}

/// What a computer puts or hides in a folder of its own accord, as `isLeftThere` in the page.
fn is_left_there(name: &str) -> bool {
    name.starts_with('.')
        || ["thumbs.db", "desktop.ini"]
            .iter()
            .any(|left| name.eq_ignore_ascii_case(left))
}

fn measure(files: &mut [Found], kinds: &[String]) {
    let is_wanted = |name: &str| {
        let ending = Path::new(name).extension().and_then(|it| it.to_str());
        ending.is_some_and(|ending| kinds.iter().any(|kind| kind.eq_ignore_ascii_case(ending)))
    };
    let share = files.len().div_ceil(AT_ONCE).max(1);
    thread::scope(|scope| {
        for some in files.chunks_mut(share) {
            scope.spawn(|| {
                for file in some.iter_mut().filter(|file| is_wanted(&file.name)) {
                    // Whoever reads one that is gone by now is told so.
                    file.size = fs::metadata(&file.path).map_or(0, |about| about.len());
                }
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of the test's own, which goes with it.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let name = format!("ra-atr-files-{name}-{}", std::process::id());
            let folder = std::env::temp_dir().join(name);
            let _ = fs::remove_dir_all(&folder);
            fs::create_dir(&folder).unwrap();
            Self(folder)
        }

        fn write(&self, name: &str, bytes: &[u8]) -> PathBuf {
            let place = self.0.join(name);
            fs::create_dir_all(place.parent().unwrap()).unwrap();
            fs::write(&place, bytes).unwrap();
            place
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn sizes(given: &Given) -> Vec<(&str, u64)> {
        let mut all: Vec<_> = given
            .files
            .iter()
            .map(|file| (file.name.as_str(), file.size))
            .collect();
        all.sort();
        all
    }

    fn kinds() -> Vec<String> {
        vec!["jpg".into()]
    }

    #[test]
    fn finds_what_is_in_a_folder_and_leaves_what_is_hidden() {
        let folder = Folder::new("folder");
        for name in [
            "a.jpg",
            "B.JPG",
            "note.txt",
            "within/å.jpg",
            ".hidden/c.jpg",
            "Thumbs.db",
        ] {
            folder.write(name, b"four");
        }
        let found = given(std::slice::from_ref(&folder.0), &kinds()).unwrap();
        assert_eq!(
            sizes(&found),
            [("B.JPG", 4), ("a.jpg", 4), ("note.txt", 0), ("å.jpg", 4)]
        );
        let name = folder.0.file_name().unwrap().to_str().unwrap();
        assert_eq!(found.folder.as_deref(), Some(name));
    }

    #[test]
    fn takes_files_and_folders_together() {
        let folder = Folder::new("together");
        let file = folder.write("a.tif", b"four");
        folder.write("within/b.jpg", b"to");
        let found = given(&[file, folder.0.join("within")], &kinds()).unwrap();
        // What a person has named themselves is asked for whatever it is.
        assert_eq!(sizes(&found), [("a.tif", 4), ("b.jpg", 2)]);
        assert_eq!(found.folder, None);
        assert!(given(&[folder.0.join("gone.jpg")], &kinds()).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn names_links_and_does_not_follow_them() {
        let folder = Folder::new("links");
        let elsewhere = Folder::new("elsewhere");
        elsewhere.write("secret.jpg", b"four");
        std::os::unix::fs::symlink(&elsewhere.0, folder.0.join("link")).unwrap();
        let found = given(std::slice::from_ref(&folder.0), &kinds()).unwrap();
        assert_eq!((found.files.len(), found.links), (0, vec!["link".into()]));
    }

    #[test]
    fn measures_more_files_than_it_asks_for_at_a_time() {
        let folder = Folder::new("many");
        for n in 0..100 {
            folder.write(&format!("{n:03}.jpg"), &vec![0; n]);
        }
        let found = given(std::slice::from_ref(&folder.0), &kinds()).unwrap();
        let expected: Vec<u64> = (0..100).collect();
        let found: Vec<u64> = sizes(&found).iter().map(|(_, size)| *size).collect();
        assert_eq!(found, expected);
    }

    #[test]
    fn puts_a_text_beside_a_scan_and_never_over_a_file() {
        let folder = Folder::new("beside");
        let scan = folder.write("within/a.jpg", b"four");
        assert!(put_beside(&scan, "a.txt", "Åhr 1874").unwrap());
        let place = folder.0.join("within/a.txt");
        assert_eq!(fs::read_to_string(&place).unwrap(), "Åhr 1874");
        assert!(!put_beside(&scan, "a.txt", "else").unwrap());
        assert_eq!(fs::read_to_string(&place).unwrap(), "Åhr 1874");
        for name in [
            "../a.txt",
            "/tmp/a.txt",
            "a.jpg",
            "a.sh",
            "a",
            "..",
            "",
            "b:a.txt",
            "b\\a.txt",
        ] {
            assert!(put_beside(&scan, name, "").is_err(), "{name}");
        }
        assert_eq!(fs::read_dir(folder.0.join("within")).unwrap().count(), 2);
    }

    #[test]
    fn gives_a_part_of_a_file_and_less_only_at_its_end() {
        let folder = Folder::new("part");
        let file = folder.write("a.jpg", b"0123456789");
        assert_eq!(read(&file, 0, 4).unwrap(), b"0123");
        assert_eq!(read(&file, 8, 4).unwrap(), b"89");
        assert_eq!(read(&file, 20, 4).unwrap(), b"");
        assert!(read(&folder.0.join("gone.jpg"), 0, 4).is_err());
    }
}

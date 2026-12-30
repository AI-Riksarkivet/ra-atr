//! A folder on this computer for the files of the models. WebKitGTK gives the files that an app keeps in its web view one
//! gigabyte together, and one model is larger: it was downloaded again at every start.
//!
//! The app asks at `models://localhost/<path>` (src/lib/model-store.ts): GET, HEAD, PUT and DELETE of a file there. DELETE of
//! `models://localhost/` takes away all that is in it. Some
//! of a file's bytes, those from one place up to another, are at `<path>?from=<place>&to=<place>`.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use tauri::http::{Method, Request, Response, StatusCode, header};
use tauri::{Builder, Manager, Wry};

/// Where the app's own pages come from: no other page may ask.
const APP: &str = "tauri://localhost";

/// Held by whoever writes or removes a file. The web view asks for several at once, and two of one name would get into
/// each other.
static CHANGE: Mutex<()> = Mutex::new(());

pub fn serve(app: Builder<Wry>) -> Builder<Wry> {
    app.register_asynchronous_uri_scheme_protocol("models", |context, request, responder| {
        // Where there is no such place, the app gets no answer that it may read, and keeps the files in its web view.
        let Ok(data) = context.app_handle().path().app_local_data_dir() else {
            return responder.respond(Response::new(Vec::new()));
        };
        tauri::async_runtime::spawn_blocking(move || {
            responder.respond(answer(&data.join("models"), &request));
        });
    })
}

fn answer(folder: &Path, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let (status, body) = ask(folder, request).unwrap_or_else(|error| match error.kind() {
        ErrorKind::NotFound => (StatusCode::NOT_FOUND, Vec::new()),
        ErrorKind::InvalidInput => (StatusCode::BAD_REQUEST, Vec::new()),
        // As when the disk is full.
        _ => (
            StatusCode::INTERNAL_SERVER_ERROR,
            error.to_string().into_bytes(),
        ),
    });
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    let mut say = |name, value| headers.insert(name, header::HeaderValue::from_static(value));
    say(header::CONTENT_TYPE, "application/octet-stream");
    say(header::ACCESS_CONTROL_ALLOW_ORIGIN, APP);
    say(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        "GET, HEAD, PUT, DELETE",
    );
    response
}

fn ask(folder: &Path, request: &Request<Vec<u8>>) -> io::Result<(StatusCode, Vec<u8>)> {
    let done = |()| (StatusCode::OK, Vec::new());
    let place = Place::at(folder, request.uri().path())?;
    match (request.method(), &place) {
        // The web view asks whether it may, before it changes anything.
        (&Method::OPTIONS, _) => Ok(done(())),
        // Whether there is such a folder here.
        (&Method::GET, Place::Folder) => fs::create_dir_all(folder).map(done),
        // A folder is there as well, and is no file.
        (&Method::HEAD, Place::File(file)) if file.is_file() => Ok(done(())),
        (&Method::GET, Place::File(file)) if file.is_file() => {
            read(file, request.uri().query()).map(|bytes| (StatusCode::OK, bytes))
        }
        (&Method::HEAD | &Method::GET, Place::File(_)) => Err(ErrorKind::NotFound.into()),
        (&Method::PUT, Place::File(file)) => write(file, request.body()).map(done),
        (&Method::DELETE, Place::File(file)) => remove(folder, file).map(done),
        (&Method::DELETE, Place::Folder) => clear(folder).map(done),
        _ => Ok((StatusCode::METHOD_NOT_ALLOWED, Vec::new())),
    }
}

/// What an address names here.
enum Place {
    Folder,
    /// Somewhere in the folder, whether there is one or not.
    File(PathBuf),
}

impl Place {
    /// An address that leads out of the folder names nothing.
    fn at(folder: &Path, address: &str) -> io::Result<Self> {
        let name = Path::new(address.trim_start_matches('/'));
        if name.as_os_str().is_empty() {
            return Ok(Self::Folder);
        }
        if name
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
        {
            Ok(Self::File(folder.join(name).components().collect()))
        } else {
            Err(ErrorKind::InvalidInput.into())
        }
    }
}

/// All of a file, or what there is of it between the two places that are asked for.
fn read(file: &Path, asked: Option<&str>) -> io::Result<Vec<u8>> {
    let Some(asked) = asked else {
        return fs::read(file);
    };
    let (from, to) = places(asked).ok_or(ErrorKind::InvalidInput)?;
    let mut file = File::open(file)?;
    // No more than there is: the page says both numbers.
    let some = to.min(file.metadata()?.len()).saturating_sub(from);
    file.seek(SeekFrom::Start(from))?;
    let mut bytes = Vec::with_capacity(usize::try_from(some).unwrap_or(0));
    file.take(to.saturating_sub(from)).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn places(asked: &str) -> Option<(u64, u64)> {
    let (from, to) = asked.strip_prefix("from=")?.split_once("&to=")?;
    Some((from.parse().ok()?, to.parse().ok()?))
}

/// The other name under which a file is written until it is whole. What lies there is removed when this goes out of
/// scope, whether the writing succeeded or not. A program that is killed leaves it, for whoever writes or removes that
/// file next.
struct Begun(PathBuf);

impl Begun {
    fn of(file: &Path) -> Self {
        let mut name = file.as_os_str().to_owned();
        name.push(".begun");
        Self(name.into())
    }
}

impl Drop for Begun {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// All of the file or none of it, even on a computer that goes off meanwhile.
fn write(file: &Path, bytes: &[u8]) -> io::Result<()> {
    let _alone = CHANGE.lock().unwrap_or_else(PoisonError::into_inner);
    fs::create_dir_all(file.parent().ok_or(ErrorKind::InvalidInput)?)?;
    let begun = Begun::of(file);
    let mut to = File::create(&begun.0)?;
    to.write_all(bytes)?;
    // Without this the name may be on the disk before the bytes are.
    to.sync_all()?;
    fs::rename(&begun.0, file)
}

/// With the folders that are empty then.
fn remove(folder: &Path, file: &Path) -> io::Result<()> {
    let _alone = CHANGE.lock().unwrap_or_else(PoisonError::into_inner);
    drop(Begun::of(file));
    match fs::remove_file(file) {
        Err(error) if error.kind() != ErrorKind::NotFound => return Err(error),
        _ => {}
    }
    for empty in file
        .ancestors()
        .skip(1)
        .take_while(|above| *above != folder)
    {
        if fs::remove_dir(empty).is_err() {
            break;
        }
    }
    Ok(())
}

/// All that is in the folder, which stays: somebody may have put it on another disk, with a link in its place. A link that
/// is in it goes itself, and not what it leads to.
fn clear(folder: &Path) -> io::Result<()> {
    let _alone = CHANGE.lock().unwrap_or_else(PoisonError::into_inner);
    let there = match fs::read_dir(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
        there => there?,
    };
    for each in there {
        let each = each?;
        if each.file_type()?.is_dir() {
            fs::remove_dir_all(each.path())?;
        } else {
            fs::remove_file(each.path())?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of the test's own, which goes with it.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let folder = std::env::temp_dir().join(format!("ra-atr-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&folder);
            Self(folder.join("models"))
        }

        fn ask(&self, method: Method, path: &str, body: &[u8]) -> (u16, Vec<u8>) {
            let request = Request::builder()
                .method(method)
                .uri(format!("models://localhost/{path}"))
                .body(body.to_vec())
                .unwrap();
            let response = answer(&self.0, &request);
            assert_eq!(response.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN], APP);
            (response.status().as_u16(), response.into_body())
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(self.0.parent().unwrap());
        }
    }

    const PART: &str = "huggingface.co/some/decoder.onnx/bytes=0-3&of=3&version=1";
    const FILE: &str = "huggingface.co/some/decoder.onnx";

    #[test]
    fn keeps_what_is_put_there() {
        let folder = Folder::new("keeps");
        assert_eq!(folder.ask(Method::GET, "", b"").0, 200);
        assert_eq!(folder.ask(Method::GET, PART, b"").0, 404);
        assert_eq!(folder.ask(Method::PUT, PART, b"abc").0, 200);
        assert_eq!(folder.ask(Method::PUT, PART, b"xyz").0, 200);
        assert_eq!(folder.ask(Method::HEAD, PART, b""), (200, vec![]));
        assert_eq!(folder.ask(Method::GET, PART, b""), (200, b"xyz".to_vec()));
        assert_eq!(folder.ask(Method::HEAD, FILE, b"").0, 404);
        assert_eq!(fs::read_dir(folder.0.join(FILE)).unwrap().count(), 1);
    }

    #[test]
    fn gives_some_of_a_file() {
        let folder = Folder::new("some");
        folder.ask(Method::PUT, PART, b"abcdef");
        let ask = |some: &str| folder.ask(Method::GET, &format!("{PART}?{some}"), b"");
        assert_eq!(ask("from=1&to=3"), (200, b"bc".to_vec()));
        assert_eq!(ask("from=0&to=6"), (200, b"abcdef".to_vec()));
        // Only what there is.
        assert_eq!(ask("from=5&to=7"), (200, b"f".to_vec()));
        assert_eq!(ask("from=9&to=12"), (200, vec![]));
        assert_eq!(ask("from=3&to=1"), (200, vec![]));
        for some in ["from=-1&to=3", "from=1", "to=3", "bytes=1-3"] {
            assert_eq!(ask(some).0, 400, "{some}");
        }
        let nowhere = format!("{FILE}?from=0&to=1");
        assert_eq!(folder.ask(Method::GET, &nowhere, b"").0, 404);
    }

    #[test]
    fn leaves_no_empty_folder_behind() {
        let folder = Folder::new("removes");
        let other = "huggingface.co/other/encoder.onnx/parts";
        folder.ask(Method::PUT, PART, b"abc");
        folder.ask(Method::PUT, other, b"{}");
        assert_eq!(folder.ask(Method::DELETE, PART, b"").0, 200);
        assert_eq!(folder.ask(Method::DELETE, PART, b"").0, 200);
        assert!(!folder.0.join("huggingface.co/some").exists());
        assert_eq!(folder.ask(Method::GET, other, b"").0, 200);
        folder.ask(Method::DELETE, other, b"");
        assert_eq!(fs::read_dir(&folder.0).unwrap().count(), 0);
    }

    #[test]
    fn does_not_leave_the_folder() {
        let folder = Folder::new("stays");
        for path in ["../secret", "some/../../secret", ".."] {
            assert_eq!(folder.ask(Method::PUT, path, b"abc").0, 400, "{path}");
        }
        assert_eq!(folder.ask(Method::POST, PART, b"").0, 405);
    }

    /// As a program that was killed while it wrote leaves it.
    fn half_of(folder: &Folder, part: &str) -> PathBuf {
        folder.ask(Method::PUT, part, b"abc");
        let file = folder.0.join(part);
        let mut name = file.file_name().unwrap().to_owned();
        name.push(".begun");
        let begun = file.with_file_name(name);
        fs::rename(&file, &begun).unwrap();
        begun
    }

    #[test]
    fn goes_over_what_a_killed_program_had_begun() {
        let folder = Folder::new("begun-again");
        let begun = half_of(&folder, PART);
        assert_eq!(folder.ask(Method::GET, PART, b"").0, 404);
        assert_eq!(folder.ask(Method::PUT, PART, b"abc").0, 200);
        assert!(!begun.exists());
    }

    #[test]
    fn removes_what_a_killed_program_had_begun() {
        let folder = Folder::new("begun-removed");
        half_of(&folder, PART);
        assert_eq!(folder.ask(Method::DELETE, PART, b"").0, 200);
        assert_eq!(fs::read_dir(&folder.0).unwrap().count(), 0);
    }

    #[test]
    fn leaves_nothing_of_a_file_that_it_could_not_write() {
        let folder = Folder::new("fails");
        folder.ask(Method::PUT, PART, b"abc");
        // A folder has the name.
        assert_eq!(folder.ask(Method::PUT, FILE, b"abc").0, 500);
        let beside = folder.0.join(FILE).parent().unwrap().to_owned();
        assert_eq!(fs::read_dir(beside).unwrap().count(), 1);
        assert_eq!(folder.ask(Method::GET, PART, b""), (200, b"abc".to_vec()));
    }

    #[test]
    fn keeps_files_apart_that_are_written_at_once() {
        let folder = Folder::new("at-once");
        let names = ["some/a.onnx", "some/a.onnx_data", "some/a.json"];
        std::thread::scope(|threads| {
            for (n, name) in names.into_iter().cycle().take(64).enumerate() {
                let folder = &folder;
                threads.spawn(move || {
                    // What is in it says which one it is, and is long enough to be on its way for a while.
                    let bytes = name.as_bytes().repeat(100_000);
                    assert_eq!(folder.ask(Method::PUT, name, &bytes).0, 200, "{n}: {name}");
                });
            }
        });
        for name in names {
            let (_, kept) = folder.ask(Method::GET, name, b"");
            assert!(kept == name.as_bytes().repeat(100_000), "{name}");
        }
        assert_eq!(fs::read_dir(folder.0.join("some")).unwrap().count(), 3);
    }

    #[test]
    fn leaves_nothing_in_it_when_all_is_to_go() {
        let folder = Folder::new("clears");
        assert_eq!(folder.ask(Method::DELETE, "", b"").0, 200);
        half_of(&folder, PART);
        folder.ask(Method::PUT, "some/a.onnx", b"abc");
        folder.ask(Method::PUT, "a.json", b"abc");
        // What a link leads to is not the app's.
        let beside = folder.0.with_file_name("beside");
        fs::create_dir(&beside).unwrap();
        fs::write(beside.join("theirs"), "").unwrap();
        std::os::unix::fs::symlink(&beside, folder.0.join("link")).unwrap();
        assert_eq!(folder.ask(Method::DELETE, "", b"").0, 200);
        assert_eq!(fs::read_dir(&folder.0).unwrap().count(), 0);
        assert!(beside.join("theirs").exists());
    }

    #[test]
    fn is_not_changed_itself() {
        let folder = Folder::new("itself");
        folder.ask(Method::PUT, PART, b"abc");
        for method in [Method::PUT, Method::HEAD] {
            assert_eq!(folder.ask(method.clone(), "", b"abc").0, 405, "{method}");
        }
        assert_eq!(folder.ask(Method::GET, PART, b"").0, 200);
    }
}

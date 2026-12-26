//! A folder on this computer for the files of the models. WebKitGTK gives everything that the app keeps in its web view
//! one gigabyte, and one model is larger: it was downloaded again at every start.
//!
//! The app asks at `models://localhost/<path>` (src/lib/model-store.ts): GET, HEAD, PUT and DELETE of a file there.

use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Component, Path, PathBuf};

use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::{Builder, Manager, Wry};

/// Where the app's own pages come from: no other page may ask.
const APP: &str = "tauri://localhost";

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
    let file = file_in(folder, request.uri().path())?;
    match *request.method() {
        // The web view asks whether it may, before it changes anything.
        Method::OPTIONS => Ok(done(())),
        // Whether there is such a folder here.
        Method::GET if file == folder => fs::create_dir_all(folder).map(done),
        // A folder is there as well, and is no file.
        Method::HEAD if file.is_file() => Ok(done(())),
        Method::GET if file.is_file() => fs::read(&file).map(|bytes| (StatusCode::OK, bytes)),
        Method::HEAD | Method::GET => Err(ErrorKind::NotFound.into()),
        Method::PUT => write(&file, request.body()).map(done),
        Method::DELETE => remove(folder, &file).map(done),
        _ => Ok((StatusCode::METHOD_NOT_ALLOWED, Vec::new())),
    }
}

/// The file that an address names; an address that leads out of the folder names none.
fn file_in(folder: &Path, address: &str) -> io::Result<PathBuf> {
    let name = Path::new(address.trim_start_matches('/'));
    if name
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
    {
        Ok(folder.join(name).components().collect())
    } else {
        Err(ErrorKind::InvalidInput.into())
    }
}

/// Under another name until all of it is there: a computer that goes off meanwhile leaves no half of a file.
fn write(file: &Path, bytes: &[u8]) -> io::Result<()> {
    let begun = file.with_extension("begun");
    fs::create_dir_all(file.parent().ok_or(ErrorKind::InvalidInput)?)?;
    fs::write(&begun, bytes)
        .and_then(|()| fs::rename(&begun, file))
        .inspect_err(|_| {
            let _ = fs::remove_file(&begun);
        })
}

/// With the folders that are empty then.
fn remove(folder: &Path, file: &Path) -> io::Result<()> {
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
}

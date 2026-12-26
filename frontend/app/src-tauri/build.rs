use tauri_build::{AppManifest, Attributes};

fn main() {
    // What the page may call is in the capabilities, the app's own command as well.
    let commands = AppManifest::new().commands(&["ask_before_closing"]);
    tauri_build::try_build(Attributes::new().app_manifest(commands))
        .expect("the desktop app could not be prepared");
}

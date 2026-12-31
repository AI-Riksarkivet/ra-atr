use tauri_build::{AppManifest, Attributes};

fn main() {
    // What the page may call is in the capabilities, the app's own commands as well.
    let commands = AppManifest::new().commands(&[
        "ask_before_closing",
        "computer_memory",
        "file_read",
        "files_at",
        "save_begin",
        "save_piece",
        "save_end",
        "save_show",
        "take_opened",
        "text_beside",
    ]);
    tauri_build::try_build(Attributes::new().app_manifest(commands))
        .expect("the desktop app could not be prepared");
}

//! ra-atr in a window of its own. The app is the static site that the web version serves; the reading, the pages and
//! their text are all in the web view.

// Without this a release build opens a console beside the window on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod closing;
mod files;
mod memory;
#[cfg(target_os = "linux")]
mod models;
mod opening;
mod saving;
mod window;

use tauri::{Manager, RunEvent};

use crate::opening::Opening;
use crate::saving::Saving;

fn main() {
    // WebKitGTK leaves out the memory that threads share, without which a model computes on one core. It is left out
    // for the sake of pages that lie beside strangers' pages; in this window there are only the app's own.
    // It also lays its scroll bars over what is scrolled, where they take the presses that are for a button at the
    // edge. With this they have room of their own, as in a browser.
    // SAFETY: the program has just begun, so that no other thread can be reading the environment.
    #[cfg(target_os = "linux")]
    unsafe {
        std::env::set_var("JSC_useSharedArrayBuffer", "1");
        std::env::set_var("GTK_OVERLAY_SCROLLING", "0");
    }
    let app = tauri::Builder::default()
        // First, so that a second copy ends before it has opened anything that is the first one's.
        .plugin(window::only_one())
        .plugin(window::remembered())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            closing::ask_before_closing,
            files::files_at,
            files::file_read,
            files::text_beside,
            memory::computer_memory,
            opening::take_opened,
            saving::save_begin,
            saving::save_piece,
            saving::save_end,
            saving::save_show
        ])
        // A Mac may name files before there is a window.
        .manage(Opening::default())
        .setup(window::open);
    // It listens only where TAURI_WEBDRIVER_PORT is set, and on this computer only.
    #[cfg(feature = "trial")]
    let app = app.plugin(tauri_plugin_wdio_webdriver::init());
    #[cfg(target_os = "linux")]
    let app = models::serve(app);
    app.build(tauri::generate_context!())
        .expect("ra-atr could not open its window")
        .run(|app, event| match event {
            RunEvent::Exit => app.state::<Saving>().forget(),
            // So a Mac says it, whether the app runs already or is started for it.
            #[cfg(target_os = "macos")]
            RunEvent::Opened { urls } => {
                opening::hand_over(app, urls.iter().filter_map(|url| url.to_file_path().ok()));
            }
            _ => {}
        });
}

//! The app's one window: opened as it was left, called what its page is called, and never dead behind a picture that is
//! still there.

use std::error::Error;

use tauri::plugin::TauriPlugin;
use tauri::webview::PageLoadEvent;
use tauri::{App, Manager, WebviewWindow, WebviewWindowBuilder, Wry};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_window_state::StateFlags;

use crate::closing::{self, Closing};

/// What tauri.conf.json calls it when it names none.
const MAIN: &str = "main";

/// Another copy of the app would write over what this one keeps: whoever starts it again gets the window that is open.
pub fn only_one() -> TauriPlugin<Wry> {
    tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(window) = app.get_webview_window(MAIN) {
            bring_forward(&window);
        }
    })
}

/// Also one that is minimized.
#[cfg(not(target_os = "linux"))]
pub fn bring_forward(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Also one that is minimized, which Tauri's own calls leave where it is. A window that somebody works in gives way only
/// to one that was asked for later: it says when, in milliseconds as X counts them. Wayland goes by a token instead, which
/// Tauri's plugins do not pass on: there the window only asks for attention.
#[cfg(target_os = "linux")]
pub fn bring_forward(window: &WebviewWindow) {
    use gtk::prelude::GtkWindowExt;

    let brought = window.clone();
    let _ = window.run_on_main_thread(move || {
        if let Ok(window) = brought.gtk_window() {
            window.present_with_time((gtk::glib::monotonic_time() / 1000) as u32);
        }
    });
}

/// How the window was left is kept, but neither that it was hidden nor the full screen: the app opens to be seen, and
/// not over everything else.
pub fn remembered() -> TauriPlugin<Wry> {
    let kept = StateFlags::MAXIMIZED;
    // On Linux a window that is not maximized would come back larger by its frame, every time
    // (https://github.com/tauri-apps/plugins-workspace/issues/3553).
    #[cfg(not(target_os = "linux"))]
    let kept = kept | StateFlags::SIZE | StateFlags::POSITION;
    tauri_plugin_window_state::Builder::new()
        .with_state_flags(kept)
        .build()
}

pub fn open(app: &mut App) -> Result<(), Box<dyn Error>> {
    app.manage(Closing::default());
    let mut about = app.config().app.windows[0].clone();
    // macOS 26 writes the window's title in light letters where the window's background is dark, also on a title bar that
    // is light. Without a background of our own, the letters and the bar both follow the system's look.
    if cfg!(target_os = "macos") {
        about.background_color = None;
    }
    let window = WebviewWindowBuilder::from_config(app.handle(), &about)?
        // The page's title says where the person is, and how far a volume is read: the taskbar has it, too.
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(&title);
        })
        .on_page_load(|window, page| {
            if page.event() == PageLoadEvent::Started {
                window.state::<Closing>().forget();
            }
        })
        .build()?;
    closing::watch(&window);
    // Whoever presses a notification wants to see what it is about; the page leads there.
    let told = window.clone();
    app.notification()
        .on_action(move |_| bring_forward(&told))?;
    #[cfg(target_os = "linux")]
    page::loads_again(&window)?;
    #[cfg(target_os = "macos")]
    menu::asks_before_it_quits(app)?;
    fit(&window)?;
    // Not before it has the size that it was left with.
    window.show()?;
    Ok(())
}

/// It may have been left on a larger screen than there is now.
fn fit(window: &WebviewWindow) -> tauri::Result<()> {
    let Some(screen) = window.current_monitor()? else {
        return Ok(());
    };
    let (size, room) = (window.outer_size()?, screen.work_area().size);
    if size.width > room.width || size.height > room.height {
        window.maximize()?;
    }
    Ok(())
}

/// The page runs in a process of its own. Where that ends, as when a model needs more memory than the computer has, the
/// window on Linux goes on showing the last picture of a page that is gone. On a Mac, Tauri loads it again by itself.
#[cfg(target_os = "linux")]
mod page {
    use std::cell::Cell;
    use std::time::{Duration, Instant};

    use tauri::{Manager, WebviewWindow};
    use webkit2gtk::WebViewExt;

    use crate::closing::Closing;

    /// A page that has ended again so soon would only go on ending.
    const TOO_SOON: Duration = Duration::from_secs(10);

    pub fn loads_again(window: &WebviewWindow) -> tauri::Result<()> {
        let app = window.app_handle().clone();
        window.with_webview(move |web| {
            let ended = Cell::new(None::<Instant>);
            web.inner().connect_web_process_terminated(move |web, _| {
                app.state::<Closing>().forget();
                let before = ended.replace(Some(Instant::now()));
                if before.is_none_or(|at| at.elapsed() > TOO_SOON) {
                    web.reload();
                }
            });
        })
    }
}

/// A Mac has "Quit" in the menu bar, and Tauri's own ends the app at once, whatever the page has to lose. This one closes
/// the window, as its red button does, and the app ends with it.
#[cfg(target_os = "macos")]
mod menu {
    use tauri::menu::{Menu, MenuItem, MenuItemKind};
    use tauri::{App, Manager};

    const QUIT: &str = "quit";

    pub fn asks_before_it_quits(app: &App) -> tauri::Result<()> {
        let menu = Menu::default(app.handle())?;
        // The first one has the app's name, and "Quit" at its end.
        if let Some(MenuItemKind::Submenu(own)) = menu.items()?.first() {
            own.remove_at(own.items()?.len() - 1)?;
            own.append(&MenuItem::with_id(
                app,
                QUIT,
                "Quit ra-atr",
                true,
                Some("CmdOrCtrl+Q"),
            )?)?;
        }
        app.set_menu(menu)?;
        app.on_menu_event(|app, event| {
            if event.id() == QUIT
                && let Some(window) = app.get_webview_window(super::MAIN)
            {
                let _ = window.close();
            }
        });
        Ok(())
    }
}

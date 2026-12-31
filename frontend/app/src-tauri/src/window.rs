//! The app's one window: opened as it was left, called what its page is called, and never dead behind a picture that is
//! still there.

use std::error::Error;

use tauri::plugin::TauriPlugin;
use tauri::webview::PageLoadEvent;
use tauri::{App, Manager, Url, WebviewWindow, WebviewWindowBuilder, Wry};
use tauri_plugin_fs::FsExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_window_state::StateFlags;

use crate::closing::{self, Closing};
use crate::opening;
use crate::saving::Saving;

/// What tauri.conf.json calls it when it names none.
const MAIN: &str = "main";

/// Another copy of the app would write over what this one keeps: whoever starts it again gets the window that is open,
/// and in it the volume that they have started it with.
pub fn only_one() -> TauriPlugin<Wry> {
    tauri_plugin_single_instance::init(|app, start, folder| {
        if let Some(window) = app.get_webview_window(MAIN) {
            bring_forward(&window);
        }
        opening::hand_over(app, opening::named(start, folder.as_ref()));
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
    app.manage(Saving::default());
    let given = app.fs_scope();
    // Whoever gives the app their whole home folder does not give it what the web view keeps there.
    given.forbid_directory(app.path().app_local_data_dir()?, true)?;
    // Nobody is there to name a folder in the computer's dialog when the app is tried (tools/desktop-trial).
    #[cfg(feature = "trial")]
    given.allow_directory(app.path().home_dir()?.join("ra-atr trial"), true)?;
    let folder = std::env::current_dir().unwrap_or_default();
    opening::hand_over(app.handle(), opening::named(std::env::args_os(), &folder));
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
                window.state::<Saving>().forget();
            }
        })
        // A link to another site opens in the browser. Here it would have the memory that threads share, and there is no
        // way back.
        .on_navigation(|to| is_own(to, tauri::is_dev()))
        .build()?;
    closing::watch(&window);
    // Whoever presses a notification wants to see what it is about; the page leads there.
    let told = window.clone();
    app.notification()
        .on_action(move |_| bring_forward(&told))?;
    #[cfg(any(target_os = "linux", windows))]
    page::loads_again(&window)?;
    #[cfg(target_os = "macos")]
    menu::asks_before_it_quits(app)?;
    // The app is of use in any size.
    let _ = fit(&window);
    // Not before it has the size that it was left with.
    window.show()?;
    Ok(())
}

/// Whether a page is the app's, or an empty one that it makes itself. `is_dev`: it comes from the server that
/// `bun run dev` starts.
fn is_own(page: &Url, is_dev: bool) -> bool {
    match page.scheme() {
        "tauri" | "about" | "blob" => true,
        "http" | "https" => match page.host_str() {
            // So Windows calls what is `tauri://localhost` elsewhere.
            Some("tauri.localhost") => true,
            Some("localhost") => is_dev,
            _ => false,
        },
        _ => false,
    }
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
/// window goes on showing the last picture of a page that is gone, or an error page of the web view's. On a Mac, Tauri
/// loads it again by itself.
#[cfg(any(target_os = "linux", windows))]
mod page {
    use std::cell::Cell;
    use std::time::{Duration, Instant};

    use tauri::{AppHandle, Manager, WebviewWindow};
    use tauri_plugin_dialog::DialogExt;

    use crate::closing::Closing;

    /// A page that has ended again so soon would only go on ending.
    const TOO_SOON: Duration = Duration::from_secs(10);
    const ENDED: &str = "The page has ended twice, perhaps because the computer has too little memory for it. Close \
         RA-ATR and start it again. Your volumes are kept.";

    struct Ends {
        app: AppHandle,
        before: Cell<Option<Instant>>,
    }

    impl Ends {
        fn new(window: &WebviewWindow) -> Self {
            Self {
                app: window.app_handle().clone(),
                before: Cell::new(None),
            }
        }

        /// It has ended: whether it is to be loaded again. If not, the person is told.
        fn loads_again(&self) -> bool {
            self.app.state::<Closing>().forget();
            let before = self.before.replace(Some(Instant::now()));
            let is_to = before.is_none_or(|at| at.elapsed() > TOO_SOON);
            if !is_to {
                // Nothing in the window answers.
                self.app.dialog().message(ENDED).show(|_| {});
            }
            is_to
        }
    }

    #[cfg(target_os = "linux")]
    pub fn loads_again(window: &WebviewWindow) -> tauri::Result<()> {
        use webkit2gtk::WebViewExt;

        let ends = Ends::new(window);
        window.with_webview(move |web| {
            web.inner().connect_web_process_terminated(move |web, _| {
                if ends.loads_again() {
                    web.reload();
                }
            });
        })
    }

    #[cfg(windows)]
    pub fn loads_again(window: &WebviewWindow) -> tauri::Result<()> {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_PROCESS_FAILED_KIND,
            COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
        };
        use webview2_com::ProcessFailedEventHandler;

        let ends = Ends::new(window);
        window.with_webview(move |web| {
            let failed = ProcessFailedEventHandler::create(Box::new(move |web, about| {
                let (Some(web), Some(about)) = (web, about) else {
                    return Ok(());
                };
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                // SAFETY: WebView2 calls this on the window's thread, with objects that live until it returns.
                unsafe { about.ProcessFailedKind(&mut kind)? };
                // The web view starts its other processes again by itself.
                if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                    && ends.loads_again()
                {
                    unsafe { web.Reload()? };
                }
                Ok(())
            }));
            // SAFETY: Tauri gives the controller of a web view that is there, on the window's thread.
            let _ = unsafe {
                web.controller()
                    .CoreWebView2()
                    .and_then(|web| web.add_ProcessFailed(&failed, &mut 0))
            };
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_on_the_apps_own_pages() {
        let is_own = |page: &str, is_dev| is_own(&Url::parse(page).unwrap(), is_dev);
        for page in [
            "tauri://localhost/viewer",
            "http://tauri.localhost/",
            "about:blank",
        ] {
            assert!(is_own(page, false), "{page}");
        }
        let near = [
            "https://tauri.localhost.example.com/",
            "http://localhost:5173/",
            "file:///etc/passwd",
        ];
        for page in near {
            assert!(!is_own(page, false), "{page}");
        }
        assert!(is_own("http://localhost:5173/", true));
    }
}

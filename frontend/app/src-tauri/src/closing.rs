//! Whether the page is asked before the window closes. Tauri can ask it, too, but goes on asking a page that has ended
//! or was loaded again: nobody answers then, and the window cannot be closed any more.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use tauri::{Emitter, Manager, State, WebviewWindow, WindowEvent};

use crate::window::bring_forward;

/// Who closes the window a second time after so long has waited in vain for the page's question.
const PATIENCE: Duration = Duration::from_secs(2);

#[derive(Default)]
pub struct Closing(Mutex<Page>);

/// What the page has to say when the window is closed.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum Page {
    /// Nothing: the window may close.
    #[default]
    LetsGo,
    /// It wants to ask the person first, since they would lose something.
    Asks,
    /// It was told at this moment that the window is to close, and has not answered yet.
    Silent(Instant),
}

impl Page {
    /// The window is closed at this moment: whether it goes, or the page is told of it.
    fn goes(&mut self, now: Instant) -> bool {
        match *self {
            Self::LetsGo => true,
            Self::Asks => {
                *self = Self::Silent(now);
                false
            }
            Self::Silent(since) => now.duration_since(since) > PATIENCE,
        }
    }
}

impl Closing {
    fn page(&self) -> MutexGuard<'_, Page> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The window is closed now: whether it goes, or the page is to be told of it.
    fn goes(&self) -> bool {
        self.page().goes(Instant::now())
    }

    /// The page that wanted to ask is gone.
    pub fn forget(&self) {
        *self.page() = Page::LetsGo;
    }
}

/// The page says so when it has something to lose and when it has not any more, and also as soon as it hears that the
/// window is to close: it closes the window itself once the person has agreed.
#[tauri::command]
pub fn ask_before_closing(closing: State<'_, Closing>, on: bool) {
    *closing.page() = if on { Page::Asks } else { Page::LetsGo };
}

pub fn watch(window: &WebviewWindow) {
    let told = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event
            && !told.state::<Closing>().goes()
        {
            api.prevent_close();
            // It may be closed from the taskbar while it is minimized: nobody would see the question.
            bring_forward(&told);
            let _ = told.emit("closing", ());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closes_at_once_where_nothing_would_be_lost() {
        assert!(Page::default().goes(Instant::now()));
    }

    #[test]
    fn leaves_it_to_a_page_that_answers() {
        let now = Instant::now();
        let mut page = Page::Asks;
        assert!(!page.goes(now));
        // A second press before it can have answered, as a double click is.
        assert!(!page.goes(now + PATIENCE / 10));
        // It has asked, and the person has stayed.
        page = Page::Asks;
        assert!(!page.goes(now + PATIENCE * 10));
    }

    #[test]
    fn closes_over_a_page_that_does_not_answer() {
        let now = Instant::now();
        let mut page = Page::Asks;
        assert!(!page.goes(now));
        assert!(page.goes(now + PATIENCE * 2));
    }

    #[test]
    fn does_not_wait_for_a_page_that_is_gone() {
        let closing = Closing::default();
        *closing.page() = Page::Asks;
        closing.forget();
        assert!(closing.goes());
    }
}

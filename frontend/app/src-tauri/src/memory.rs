//! How much memory the computer has. While it reads, a model takes 4 to 6 GB of it, and the page says beforehand where
//! that may be too much. Only on Windows does the web view tell a page itself.

/// All of it, in bytes. Nothing where the system does not say, and on Windows.
#[tauri::command]
pub fn computer_memory() -> Option<u64> {
    total()
}

#[cfg(target_os = "linux")]
fn total() -> Option<u64> {
    total_in(&std::fs::read_to_string("/proc/meminfo").ok()?)
}

/// Its first line is `MemTotal:       65574116 kB`.
#[cfg(target_os = "linux")]
fn total_in(meminfo: &str) -> Option<u64> {
    let total = meminfo
        .lines()
        .find_map(|line| line.strip_prefix("MemTotal:"))?;
    let kilobytes: u64 = total.trim().strip_suffix("kB")?.trim().parse().ok()?;
    kilobytes.checked_mul(1024)
}

#[cfg(target_os = "macos")]
fn total() -> Option<u64> {
    Some(objc2_foundation::NSProcessInfo::processInfo().physicalMemory())
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
fn total() -> Option<u64> {
    None
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn reads_what_linux_says_of_the_memory() {
        let meminfo = "MemTotal:        7962516 kB\nMemFree:          412300 kB\n";
        assert_eq!(total_in(meminfo), Some(7_962_516 * 1024));
    }

    #[test]
    fn says_nothing_where_that_is_written_otherwise() {
        for meminfo in [
            "",
            "MemFree: 412300 kB\n",
            "MemTotal: much\n",
            "MemTotal: 8 GB\n",
        ] {
            assert_eq!(total_in(meminfo), None, "{meminfo:?}");
        }
    }

    #[test]
    fn knows_the_memory_of_this_computer() {
        assert!(total().is_some_and(|bytes| bytes > 1 << 30));
    }
}

//! opendebrief-callwindow: which call app is on the microphone, and who its window shows in the call and talking.
//! Windows and Linux; native/call-window-mac is the Mac's. Adapted from Yogurt's yogurt-system (MIT, see THIRD_PARTY_NOTICES.md); its dictation, clipboard and
//! keyboard commands are left out, so this program never reads keys and never writes to other apps.
//!
//!   mic-apps               [{"bundleId","name","pid"}] for each app recording from a microphone now
//!   call-watch MS ID...    one JSON line every MS with the call app's windows, until stdin closes
//!   allow-names            Linux: turn on the desktop's accessibility setting, which browsers and call apps look at when
//!                          they start
//!
//! IDs are the program's file name: "zoom.exe" (lower case) on Windows, "zoom" or a Flatpak app id on Linux.

#[allow(dead_code)]
mod parse;

#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
mod call;
#[cfg(target_os = "linux")]
mod atspi;
#[cfg(target_os = "linux")]
mod calls;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(windows)]
mod win;
#[cfg(windows)]
mod wincalls;

const USAGE: &str = "opendebrief-callwindow mic-apps | call-watch MS APP_ID... | allow-names";

#[cfg(any(windows, target_os = "linux"))]
fn out(v: serde_json::Value) {
    use std::io::Write;
    let mut stdout = std::io::stdout().lock();
    let _ = writeln!(stdout, "{v}");
    let _ = stdout.flush();
}

fn fail(msg: &str) -> ! {
    eprintln!("{msg}");
    std::process::exit(1)
}

#[cfg(windows)]
use {win::mic_apps, wincalls::watch};
#[cfg(target_os = "linux")]
use {calls::watch, linux::mic_apps};

#[cfg(any(windows, target_os = "linux"))]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("mic-apps") => out(parse::apps_json(&mic_apps())),
        Some("call-watch") if args.len() >= 3 => watch(args[1].parse().unwrap_or(400), &args[2..]),
        #[cfg(target_os = "linux")]
        Some("allow-names") => {
            if let Err(e) = atspi::A11y::connect() {
                fail(&e)
            }
        }
        _ => fail(USAGE),
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
fn main() {
    fail(&format!("Windows and Linux only: {USAGE}"))
}

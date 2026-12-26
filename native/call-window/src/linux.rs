//! Linux: who records from a microphone (PulseAudio, or PipeWire through pipewire-pulse).

use crate::parse::{self, MicApp, Stream};
use libpulse_binding as pulse;
use pulse::callbacks::ListResult;
use pulse::context::introspect::{SourceInfo, SourceOutputInfo};
use pulse::context::{Context, FlagSet, State};
use pulse::mainloop::standard::{IterateResult, Mainloop};
use std::cell::RefCell;
use std::collections::HashSet;
use std::rc::Rc;
use std::sync::mpsc;
use std::time::Duration;

/** Monitor sources (a speaker's sound) and every recording stream, from the sound server */
fn pulse_streams() -> Result<(HashSet<u32>, Vec<Stream>), String> {
    let mut ml = Mainloop::new().ok_or("no main loop")?;
    let mut ctx = Context::new(&ml, "opendebrief-callwindow").ok_or("no context")?;
    // never start a sound server just to ask it
    ctx.connect(None, FlagSet::NOAUTOSPAWN, None).map_err(|e| format!("no sound server: {e}"))?;
    fn turn(ml: &mut Mainloop) -> Result<(), String> {
        match ml.iterate(true) {
            IterateResult::Success(_) => Ok(()),
            _ => Err("sound server loop ended".to_string()),
        }
    }
    loop {
        turn(&mut ml)?;
        match ctx.get_state() {
            State::Ready => break,
            State::Failed | State::Terminated => return Err("no sound server".into()),
            _ => {}
        }
    }
    let monitors = Rc::new(RefCell::new(HashSet::new()));
    let streams = Rc::new(RefCell::new(Vec::new()));
    let intro = ctx.introspect();
    let m = monitors.clone();
    let sources = intro.get_source_info_list(move |r: ListResult<&SourceInfo>| {
        if let ListResult::Item(s) = r {
            if s.monitor_of_sink.is_some() {
                m.borrow_mut().insert(s.index);
            }
        }
    });
    let o = streams.clone();
    let outputs = intro.get_source_output_info_list(move |r: ListResult<&SourceOutputInfo>| {
        if let ListResult::Item(s) = r {
            let props = parse::PULSE_KEYS.iter().filter_map(|k| s.proplist.get_str(k).map(|v| (k.to_string(), v))).collect();
            o.borrow_mut().push(Stream { source: s.source, corked: s.corked, props });
        }
    });
    while sources.get_state() == pulse::operation::State::Running || outputs.get_state() == pulse::operation::State::Running {
        turn(&mut ml)?;
    }
    ctx.disconnect();
    let monitors = std::mem::take(&mut *monitors.borrow_mut());
    let streams = std::mem::take(&mut *streams.borrow_mut());
    Ok((monitors, streams))
}

fn flatpak_of(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    parse::flatpak_of_cgroup(&std::fs::read_to_string(format!("/proc/{pid}/cgroup")).ok()?)
}

pub fn mic_apps() -> Vec<MicApp> {
    // a sound server that never answers must not hold up the caller
    let (answered, answer) = mpsc::channel::<()>();
    std::thread::spawn(move || {
        if answer.recv_timeout(Duration::from_secs(4)) == Err(mpsc::RecvTimeoutError::Timeout) {
            eprintln!("the sound server did not answer");
            std::process::exit(1)
        }
    });
    let apps = match pulse_streams() {
        Ok((monitors, streams)) => parse::pulse_apps(&streams, &monitors, flatpak_of),
        Err(e) => {
            eprintln!("{e}");
            Vec::new()
        }
    };
    drop(answered);
    apps
}

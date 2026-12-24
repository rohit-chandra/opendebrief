#!/bin/sh
# Gives scripts/e2e.mjs a desktop on a machine that has none: a screen (Xvfb) with a window manager and a compositor, a
# D-Bus session with accessibility on, and PulseAudio with virtual speakers and a virtual microphone. Runs the command
# given inside it: scripts/linux-desktop.sh node scripts/e2e.mjs APP
set -eu
if [ "${1:-}" != --inside ]; then
  exec dbus-run-session -- xvfb-run -a -s '-screen 0 1440x900x24' "$0" --inside "$@"
fi
shift
pulseaudio --kill 2>/dev/null || true
pulseaudio -D -n --exit-idle-time=-1 --load=module-native-protocol-unix
pactl load-module module-null-sink sink_name=speakers >/dev/null
pactl load-module module-null-sink sink_name=micfeed >/dev/null
pactl load-module module-remap-source master=micfeed.monitor source_name=virtmic source_properties=device.description=VirtualMic >/dev/null
# a call keeps its sound open; without one, an idle null sink starts a new sound up to 2 s late
for sink in speakers micfeed; do pacat --latency-msec=50 --device=$sink /dev/zero & done
pactl set-default-sink speakers
pactl set-default-source virtmic
openbox >/dev/null 2>&1 &
picom --backend xrender >/dev/null 2>&1 &
gdbus call --session -d org.a11y.Bus -o /org/a11y/bus -m org.freedesktop.DBus.Properties.Set org.a11y.Status IsEnabled '<true>' >/dev/null
sleep 1
status=0
"$@" || status=$?
pulseaudio --kill || true
exit $status

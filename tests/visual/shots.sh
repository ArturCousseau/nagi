#!/usr/bin/env bash
# The screens that must not change when only the arrangement of a theme does (44a):
# the top bar, the audio / Wi-Fi / Bluetooth / battery / notifications panels, the Nagi menu,
# the volume OSD, the shut down dialog, the lock screen and (44e) the dock, alt-tab, the overview and
# the capture's mode bar (shot and record), one PNG each, from the nested
# session of THIS checkout (`dev/bin/nagi-dev nested start --fake-system` first: fake
# Wi-Fi, Bluetooth, audio and battery, so both runs show the same things).
#   tests/visual/shots.sh <out-dir>     then   tests/visual/compare.sh <dir-a> <dir-b>
#   FROM=nagi-akane tests/visual/shots.sh <out-dir>   (or: tests/visual/compare.sh --switch <out-dir>)
# Never touches the real session: every command goes through `nested run` / `nested shot`.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
out=${1:?usage: shots.sh <out-dir>}
nd=${NAGI_DEV:-$repo/dev/bin/nagi-dev}   # NAGI_DEV: another checkout's nagi-dev (the one whose nested is running)
mkdir -p "$out"

# 44e: the windows' screens (alt-tab, overview, dock, the capture's mode bar) use solid-colour foot
# windows (no text, no cursor): two on workspace 1, one on 2. FROM=<theme id>: the shell starts in
# that theme, opens a few screens and switches live to Shizuka before any shot (a live switch must
# leave nothing behind: the shots must equal a run started in Shizuka).
# Still frames: the test terminal (a blinking cursor, a prompt that redraws) is closed and the
# shell restarts with a test config whose wallpaper is the theme's flat background, so two
# shots of one session are identical (checked: compare -metric AE → 0).
cfg=$(mktemp -d); state=$(mktemp -d); trap 'rm -rf "$cfg" "$state"' EXIT
settings() { jq -n --arg t "$1" '{ wallpaper: "", appearance: { theme: $t }, capture: { freeze: false } }' > "$cfg/settings.json"; }
settings "${FROM:-nagi-shizuka}"
# a test dock: foot pinned (the solid windows below), a test folder, always shown
mkdir -p "$cfg/files"
jq -n --arg f "$cfg/files" '{ pinned: ["foot", "com.mitchellh.ghostty"], folders: [{ path: $f, sort: "name", view: "grid" }], autohide: "off", magnify: false }' > "$cfg/dock.json"
# the capture layer opens with this region selected (logical px of the 1280x720 output)
echo '{ "mode": "region", "record": false, "region": { "x": 210, "y": 150, "w": 520, "h": 300 } }' > "$state/capture.json"
"$nd" nested run bash -c 'for a in $(hyprctl clients -j | jq -r ".[].address"); do hyprctl dispatch "hl.dsp.window.close({ window = \"address:$a\" })" >/dev/null; done'
# A PipeWire of its own: the shell's audio service (Quickshell Pipewire) would read the REAL one,
# whose volume changes while the shots are taken (and which a test must never change). This one
# has a single null sink, "Test Speakers", the default; the shell reaches it by PIPEWIRE_REMOTE.
pw=$(mktemp -d)
cat > "$pw/test.conf" <<'CONF'
context.properties = { core.daemon = true core.name = pipewire-0 support.dbus = false log.level = 1 }
context.spa-libs = { audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }
context.modules = [
  { name = libpipewire-module-protocol-native } { name = libpipewire-module-metadata }
  { name = libpipewire-module-adapter } { name = libpipewire-module-client-node } { name = libpipewire-module-access }
]
context.objects = [
  { factory = metadata args = { metadata.name = default } }
  { factory = adapter args = { factory.name = support.null-audio-sink node.name = nagi-test-sink
      node.description = "Test Speakers" media.class = Audio/Sink audio.position = [ FL FR ] } }
]
CONF
PIPEWIRE_RUNTIME_DIR=$pw pipewire -c "$pw/test.conf" >/dev/null 2>&1 & pwpid=$!
trap 'kill $pwpid 2>/dev/null; rm -rf "$cfg" "$state" "$pw"' EXIT
for _ in $(seq 30); do [[ -S $pw/pipewire-0 ]] && break; sleep 0.1; done
PIPEWIRE_RUNTIME_DIR=$pw pw-metadata -n default 0 default.audio.sink '{"name":"nagi-test-sink"}' >/dev/null
# NAGI_FIXED_TIME: the bar's and the lock screen's clock show this time (44d), so no shot depends on the width of the time
"$nd" nested shell-restart NAGI_CONFIG_DIR="$cfg" NAGI_STATE_DIR="$state" PIPEWIRE_REMOTE="$pw/pipewire-0" NAGI_FIXED_TIME=2026-12-16T19:37:00 >/dev/null
sleep 4
# one shell only: a `nested start` just before leaves its own shell starting after this restart
# (44e: two bars and two docks in every shot). Start shots.sh once the nested session has settled.
bars=$("$nd" nested run hyprctl -j layers | jq '[.. | .namespace? // empty | select(. == "nagi-bar")] | length')
[[ $bars == 1 ]] || { echo "shots.sh: $bars bars in the nested session (two shells?); wait after nested start and run again" >&2; exit 1; }

run() { "$nd" nested run "$@"; }
shot() { sleep "${SETTLE:-2}"; "$nd" nested shot "$out/$1.png"; }

if [[ -n ${FROM:-} ]]; then
  # two rounds: the screens in the start theme, then a switch with a toast and an OSD on screen
  for to in nagi-shizuka "$FROM" nagi-shizuka; do
    for p in audio notifications; do run nagi panel open "$p"; sleep 1; run nagi panel close "$p"; sleep 0.5; done
    run nagi menu open; sleep 1; run nagi menu close; sleep 0.5
    run nagi power confirm poweroff; sleep 1; "$nd" nested key --on layer:nagi-dialog Escape >/dev/null; sleep 1
    run nagi lock demo empty; sleep 1; run nagi lock demo off; sleep 1
    run nagi notify test critical >/dev/null; run nagi notify test normal >/dev/null; run nagi osd volume 60; sleep 0.5
    run env NAGI_CONFIG_DIR="$cfg" nagi theme set "$to" >/dev/null; sleep 3   # as a user does: it also reloads the nested Hyprland
  done
  run nagi notify dismiss --all >/dev/null; run nagi notify clear >/dev/null; sleep 2
fi

shot topbar
for p in audio network bluetooth battery notifications; do
  run nagi panel open "$p"; shot "panel-$p"; run nagi panel close "$p"; sleep 0.5
done
run nagi menu open; shot menu; run nagi menu close; sleep 0.5
run nagi osd volume 60; sleep 0.9; "$nd" nested shot "$out/osd-volume.png"; sleep 2   # 0.9 s: the meter has finished its animation (blockMax 520 ms) and the card has not faded (1.5 s)
run nagi power confirm poweroff; shot dialog-poweroff
sleep 0.5
run nagi lock demo empty; shot lock; run nagi lock demo off
sleep 1

# windows: solid foot terminals, sized by the tiling (same every run)
solid() {   # <workspace> <rrggbb> <title>
  run hyprctl dispatch "hl.dsp.focus({ workspace = \"$1\" })" >/dev/null; sleep 0.4
  run setsid -f foot -T "$3" -o colors-dark.background=$2 -o colors-dark.foreground=$2 -o "colors-dark.cursor=$2 $2" -o cursor.unfocused-style=none sleep 1d >/dev/null 2>&1
  for _ in $(seq 40); do run hyprctl -j clients | jq -e --arg t "$3" 'any(.[]; .title == $t)' >/dev/null && break; sleep 0.1; done
}
# Esc on the capture layer, once it is mapped
capture_esc() {
  for _ in $(seq 30); do run hyprctl -j layers | jq -e '[.. | .namespace? // empty] | index("nagi-capture")' >/dev/null && break; sleep 0.1; done
  "$nd" nested key --on layer:nagi-capture Escape >/dev/null; sleep 1
}
# the output at the shot's scale for the whole part: a scale change restarts the thumbnails
"$nd" nested mode shot >/dev/null; sleep 1
solid 2 c0a020 solid-c
solid 1 2040c0 solid-a
solid 1 20c040 solid-b
sleep 1.5
shot dock
run nagi alttab open; shot alttab; run nagi alttab cancel; sleep 1
run nagi overview open; shot overview; run nagi overview close; sleep 1
run nagi capture ui region; shot capture-bar; capture_esc
run nagi capture ui region --record; shot capture-bar-record; capture_esc
run bash -c 'for a in $(hyprctl clients -j | jq -r ".[] | select(.title | startswith(\"solid-\")) | .address"); do hyprctl dispatch "hl.dsp.window.close({ window = \"address:$a\" })" >/dev/null; done'
"$nd" nested mode click >/dev/null
echo "shots in $out"

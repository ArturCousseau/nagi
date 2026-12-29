#!/usr/bin/env bash
# The screens that must not change when only the arrangement of a theme does (44a):
# the top bar, the audio / Wi-Fi / Bluetooth / battery / notifications panels, the Nagi menu,
# the volume OSD, the shut down dialog, the lock screen and (44e) the dock, alt-tab, the overview and
# the capture's mode bar (shot and record), (46a, 46b) the settings' General, Appearance, Shortcuts (46c), Network, Bluetooth, Sound, Power, Displays, Keyboard & input, Default apps and Notifications (46d), Bar & applets, Workspaces, Dock, Capture, Advanced and About (46e) in both themes, one PNG each, from the nested
# session of THIS checkout (`dev/bin/nagi-dev nested start --fake-system` first: fake
# Wi-Fi, Bluetooth, audio and battery, so both runs show the same things).
# 47d: everything in both themes (Akane's names end in -akane), and three more of the launcher:
# ctrl K at the root, Downloads (a list with the detail panel) and Emoji (a grid).
#   tests/visual/shots.sh <out-dir>     then   tests/visual/compare.sh <dir-a> <dir-b>
#   FROM=nagi-akane tests/visual/shots.sh <out-dir>   (or: tests/visual/compare.sh --switch <out-dir>)
#   ONLY=settings tests/visual/shots.sh <out-dir>     the settings window's pages alone
#   ONLY=settings PAGES="bar dock" SETTLE=1 …          only those pages, a shorter wait before each shot
#   THEME=test-light tests/visual/shots.sh <out-dir>  53a: every screen in that theme alone (one of
#     tests/visual/themes or of Nagi's; ACCENT=<id>: with that accent), and what the comparison
#     leaves out: the power menu, polkit, a folder open in the dock, a critical toast
#     THEMES=<dir>: the test themes are that folder's (53b: other fonts)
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
cfg=$(mktemp -d); state=$(mktemp -d); # a fixed name: the launcher's detail shows the folder's
downloads=${XDG_RUNTIME_DIR:?}/nagi-dev/shots-downloads
trap 'rm -rf "$cfg" "$state" "$downloads"' EXIT
settings() { jq -n --arg t "$1" '{ wallpaper: "", appearance: { theme: $t }, capture: { freeze: false } }' > "$cfg/settings.json"; }
settings "${THEME:-${FROM:-nagi-shizuka}}"
[[ -z ${THEME:-} ]] || cp -r "${THEMES:-$repo/tests/visual/themes}" "$cfg/themes" # never in a comparison: they'd show in Appearance
[[ -z ${ACCENT:-} ]] || NAGI_CONFIG_DIR="$cfg" NAGI_HYPR='' NAGI_NESTED='' NAGI_PATH="$repo" "$repo/bin/nagi" theme accent set "$ACCENT" >/dev/null
# a test dock: foot pinned (the solid windows below), a test folder, always shown
mkdir -p "$cfg/files"
jq -n --arg f "$cfg/files" '{ pinned: ["foot", "com.mitchellh.ghostty"], folders: [{ path: $f, sort: "name", view: "grid" }], autohide: "off", magnify: false }' > "$cfg/dock.json"
# About's diagnostics: a made-up answer of `nagi doctor --json`
jq -n '{ fail: 1, warn: 1, checks: [
  { id: "a", status: "ok", text: "packages.txt: all installed", fix: "" },
  { id: "b", status: "warn", text: "the last nagi-update was 40 days ago", fix: "nagi-update" },
  { id: "c", status: "fail", text: "package foot is not installed (packages.txt)", fix: "sudo pacman -S --needed foot" }] }' > "$cfg/doctor.json"
# 47d: the launcher's Downloads: files of a fixed age and size (NAGI_NOW below), one with a picture
rm -rf "$downloads"; mkdir -p "$downloads"
printf 'Meeting notes\n\nA short text file.\n' > "$downloads/notes.txt"
printf 'a,b\n1,2\n' > "$downloads/table.csv"
printf 'x' > "$downloads/a-file-with-a-very-long-name-that-has-to-be-cut-somewhere-in-the-list.pdf"
magick -size 640x400 gradient:'#7aa2f7-#1a1b26' -define png:exclude-chunks=date,time "$downloads/gradient.png"
touch -d @1797457000 "$downloads/gradient.png"; touch -d @1797380000 "$downloads/notes.txt"
touch -d @1797200000 "$downloads/table.csv"; touch -d @1790000000 "$downloads"/a-file*
# the capture layer opens with this region selected (logical px of the 1280x720 output)
echo '{ "mode": "region", "record": false, "region": { "x": 210, "y": 150, "w": 520, "h": 300 } }' > "$state/capture.json"
"$nd" nested run bash -c 'for a in $(hyprctl clients -j | jq -r ".[].address"); do hyprctl dispatch "hl.dsp.window.close({ window = \"address:$a\" })" >/dev/null; done'
# A PipeWire of its own (dev/nested/test-pipewire.sh): the shell's audio service would read the
# REAL one, whose volume changes while the shots are taken (and which a test must never change)
. "$repo/dev/nested/test-pipewire.sh"
pw=$(mktemp -d)
test_pipewire_start "$pw" >/dev/null || exit 1
trap 'test_pipewire_stop "$pw"; rm -rf "$cfg" "$state" "$downloads" "$pw"' EXIT
# NAGI_FIXED_TIME: the bar's and the lock screen's clock show this time (44d), so no shot depends on the width of the time
"$nd" nested shell-restart NAGI_CONFIG_DIR="$cfg" NAGI_STATE_DIR="$state" NAGI_DOWNLOADS_DIR="$downloads" NAGI_NOW=1797460620 PIPEWIRE_REMOTE="$pw/pipewire-0" NAGI_FIXED_TIME=2026-12-16T19:37:00 \
  NAGI_TEST_USER=user NAGI_TEST_HOST=machine NAGI_GREETER_SHARE="$cfg/no-greeter" \
  NAGI_TEST_ABOUT=0.0.0 NAGI_TEST_DOCTOR="$cfg/doctor.json" >/dev/null   # 46a: a made-up name in the settings' sidebar; 46d: no installed greeter; 46e: About the same in every checkout
sleep 4
# one shell only: a `nested start` just before leaves its own shell starting after this restart
# (44e: two bars and two docks in every shot). Start shots.sh once the nested session has settled.
bars=$("$nd" nested run hyprctl -j layers | jq '[.. | .namespace? // empty | select(. == "nagi-bar")] | length')
[[ $bars == 1 ]] || { echo "shots.sh: $bars bars in the nested session (two shells?); wait after nested start and run again" >&2; exit 1; }

run() { "$nd" nested run "$@"; }
# 45d2: a panel keeps moving after it opens (the Bluetooth list, the notifications' toggle): two runs of one
# checkout differed by 1000-2000 px in a panel. A shot is taken again until two in a row are identical.
shot() {
  sleep "${SETTLE:-2}"; "$nd" nested shot "$out/$1.png" >/dev/null
  local try
  for try in 1 2 3 4 5 6; do
    sleep 0.5; "$nd" nested shot "$out/.again.png" >/dev/null
    if cmp -s "$out/$1.png" "$out/.again.png"; then rm -f "$out/.again.png"; echo "nagi-dev: nested: $out/$1.png"; return 0; fi
    mv "$out/.again.png" "$out/$1.png"
  done
  echo "shots.sh: $1 never settled (6 tries)" >&2
}

if [[ -n ${FROM:-} ]]; then
  # two rounds: the screens in the start theme, then a switch with a toast and an OSD on screen
  for to in nagi-shizuka "$FROM" nagi-shizuka; do
    for p in audio notifications; do run nagi panel open "$p"; sleep 1; run nagi panel close "$p"; sleep 0.5; done
    run nagi launcher open nagi; sleep 1; run nagi launcher close; sleep 0.5
    run nagi power confirm poweroff; sleep 1; "$nd" nested key --on layer:nagi-dialog Escape >/dev/null; sleep 1
    run nagi lock demo empty; sleep 1; run nagi lock demo off; sleep 1
    run nagi notify test critical >/dev/null; run nagi notify test normal >/dev/null; run nagi osd volume 60; sleep 0.5
    run env NAGI_CONFIG_DIR="$cfg" nagi theme set "$to" >/dev/null; sleep 3   # as a user does: it also reloads the nested Hyprland
  done
  run nagi notify dismiss --all >/dev/null; run nagi notify clear >/dev/null; sleep 2
fi

# 46d: the pointer out of every window: a row under it is highlighted and names its command in the header
"$nd" nested pointer move 2 700 >/dev/null
# 47d: the shot's scale from here on. A switch before each shot left a window drawn at the old scale when the
# machine was busy, and it restarts the thumbnails
"$nd" nested mode shot >/dev/null; sleep 2

# windows: solid foot terminals, sized by the tiling (same every run)
solid() {   # <workspace> <rrggbb> <title>
  run hyprctl dispatch "hl.dsp.focus({ workspace = \"$1\" })" >/dev/null; sleep 0.4
  run setsid -f foot -T "$3" -o colors-dark.background=$2 -o colors-dark.foreground=$2 -o "colors-dark.cursor=$2 $2" -o cursor.unfocused-style=none sleep 1d >/dev/null 2>&1
  for _ in $(seq 40); do run hyprctl -j clients | jq -e --arg t "$3" 'any(.[]; .title == $t)' >/dev/null && break; sleep 0.1; done
}
close_solid() {
  run bash -c 'for a in $(hyprctl clients -j | jq -r ".[] | select(.title | startswith(\"solid-\")) | .address"); do hyprctl dispatch "hl.dsp.window.close({ window = \"address:$a\" })" >/dev/null; done'
  sleep 0.5
}
# Esc on the capture layer, once it is mapped
capture_esc() {
  for _ in $(seq 30); do run hyprctl -j layers | jq -e '[.. | .namespace? // empty] | index("nagi-capture")' >/dev/null && break; sleep 0.1; done
  "$nd" nested key --on layer:nagi-capture Escape >/dev/null; sleep 1
}
# everything but the settings, in the theme in use; $1: "" (Shizuka) or "-akane" after each name (47d)
desktop_shots() {
  local p
  shot "topbar$1"
  for p in audio network bluetooth battery notifications; do
    run nagi panel open "$p"; [[ $p == bluetooth ]] && sleep 2   # its list is read when it opens
    shot "panel-$p$1"; run nagi panel close "$p"; sleep 0.5
  done
  run nagi launcher open nagi; shot "menu$1"; run nagi launcher close; sleep 0.5
  run nagi launcher open; shot "launcher$1"
  # 47d: ctrl K at the root, a list with the detail panel, a grid
  "$nd" nested key --on layer:nagi-launcher ctrl+k >/dev/null; shot "launcher-actions$1"; run nagi launcher close; sleep 0.5
  run nagi launcher open downloads; shot "launcher-detail$1"; run nagi launcher close; sleep 0.5
  run nagi launcher open emoji; shot "launcher-grid$1"; run nagi launcher close; sleep 0.5
  run nagi osd volume 60; sleep 0.9; "$nd" nested shot "$out/osd-volume$1.png"; sleep 2   # 0.9 s: the meter has finished its animation (blockMax 520 ms) and the card has not faded (1.5 s)
  run nagi power confirm poweroff; shot "dialog-poweroff$1"
  "$nd" nested key --on layer:nagi-dialog Escape >/dev/null; sleep 0.5   # (its countdown is frozen: NAGI_FIXED_TIME)
  # the same with an app open: no countdown, the list
  solid 1 2040c0 solid-a
  run nagi power confirm logout; shot "dialog-logout$1"
  "$nd" nested key --on layer:nagi-dialog Escape >/dev/null; sleep 0.5; close_solid
  run nagi lock demo empty; shot "lock$1"; run nagi lock demo off
  sleep 1

  solid 2 c0a020 solid-c
  solid 1 2040c0 solid-a
  solid 1 20c040 solid-b
  sleep 1.5
  shot "dock$1"
  run nagi alttab open; shot "alttab$1"; run nagi alttab cancel; sleep 1
  run nagi overview open; shot "overview$1"; run nagi overview close; sleep 1
  run nagi capture ui region; shot "capture-bar$1"; capture_esc
  run nagi capture ui region --record; shot "capture-bar-record$1"; capture_esc
  close_solid
}
# what a comparison leaves out (53a)
more_shots() {
  run nagi power menu; shot "power-menu$1"; "$nd" nested key --on layer:nagi-power Escape >/dev/null; sleep 0.5
  "$nd" nested polkit one >/dev/null; shot "polkit$1"; "$nd" nested key --on layer:nagi-polkit Escape >/dev/null; sleep 0.5
  touch "$cfg/files/notes.txt" "$cfg/files/report.pdf"; mkdir -p "$cfg/files/photos"; sleep 0.5
  run nagi dock open-folder "$cfg/files" >/dev/null; shot "dock-folder$1"; run nagi dock open-folder >/dev/null; sleep 0.5
  run nagi notify test critical >/dev/null; shot "toast-critical$1"; run nagi notify dismiss --all >/dev/null; run nagi notify clear >/dev/null; sleep 0.5
}
if [[ -n ${THEME:-} && ${ONLY:-} != settings ]]; then
  desktop_shots ""
  more_shots ""
elif [[ ${ONLY:-} != settings ]]; then
  desktop_shots ""
  run env NAGI_CONFIG_DIR="$cfg" nagi theme set nagi-akane >/dev/null; sleep 3
  desktop_shots -akane
  run env NAGI_CONFIG_DIR="$cfg" nagi theme set nagi-shizuka >/dev/null; sleep 3
fi   # ONLY=settings

# 46d: two layouts, whatever this machine has (hypr.json of the test config; the nested Hyprland isn't reloaded)
echo '{ "input": { "kb_layout": "br,us", "kb_variant": "abnt2,intl", "kb_options": "grp:alts_toggle" } }' > "$cfg/hypr.json"
run nagi notify clear >/dev/null
# 46a: the settings window, Shizuka then Akane (the binds: a nested session without --base has none)
run hyprctl eval 'hl.bind("SUPER + SPACE", hl.dsp.exec_cmd("true"), { description = "Launcher" }); hl.bind("SUPER + SHIFT + SPACE", hl.dsp.exec_cmd("true"), { description = "Nagi menu" }); hl.bind("SUPER + I", hl.dsp.exec_cmd("true"), { description = "Settings" })' >/dev/null
# the Workspaces page with everything it can show; the bar goes back after it
custom_labels() {
  local kv
  for kv in style=custom layout=list label6=Q label7=W; do
    run env NAGI_CONFIG_DIR="$cfg" nagi settings set "workspaces.${kv%%=*}" "${kv#*=}" >/dev/null
  done
}
for t in ${THEME:-shizuka akane}; do
  [[ -n ${THEME:-} ]] || run env NAGI_CONFIG_DIR="$cfg" nagi theme set "nagi-$t" >/dev/null
  sleep 2
  for p in ${PAGES:-general appearance shortcuts network bluetooth sound power displays input default-apps notifications bar workspaces dock capture advanced about}; do
    [[ $p != workspaces ]] || custom_labels
    run nagi settings open "$p" >/dev/null; shot "settings-$p-$t"
    [[ $p != workspaces ]] || run env NAGI_CONFIG_DIR="$cfg" nagi settings reset workspaces >/dev/null
    run nagi settings close >/dev/null; sleep 0.3   # 46e: a new window for each page: the stamp glow, the gradient numbers and the switch keep pixels of what the window showed before
  done
  run nagi settings close >/dev/null; sleep 0.5
done
run env NAGI_CONFIG_DIR="$cfg" nagi theme set nagi-shizuka >/dev/null
"$nd" nested mode click >/dev/null
echo "shots in $out"

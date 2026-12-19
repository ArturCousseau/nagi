#!/usr/bin/env bash
# The screens that must not change when only the arrangement of a theme does (44a):
# the top bar, the audio / Wi-Fi / Bluetooth / battery / notifications panels, the Nagi menu,
# the volume OSD, the shut down dialog and the lock screen, one PNG each, from the nested
# session of THIS checkout (`dev/bin/nagi-dev nested start --fake-system` first: fake
# Wi-Fi, Bluetooth, audio and battery, so both runs show the same things).
#   tests/visual/shots.sh <out-dir>     then   tests/visual/compare.sh <dir-a> <dir-b>
# Never touches the real session: every command goes through `nested run` / `nested shot`.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
out=${1:?usage: shots.sh <out-dir>}
nd=${NAGI_DEV:-$repo/dev/bin/nagi-dev}   # NAGI_DEV: another checkout's nagi-dev (the one whose nested is running)
mkdir -p "$out"

# Still frames: the test terminal (a blinking cursor, a prompt that redraws) is closed and the
# shell restarts with a test config whose wallpaper is the theme's flat background, so two
# shots of one session are identical (checked: compare -metric AE → 0).
cfg=$(mktemp -d); trap 'rm -rf "$cfg"' EXIT
echo '{ "wallpaper": "" }' > "$cfg/settings.json"
"$nd" nested run bash -c 'for a in $(hyprctl clients -j | jq -r ".[].address"); do hyprctl dispatch "hl.dsp.window.close({ window = \"address:$a\" })" >/dev/null; done'
# NAGI_FIXED_TIME: the bar's and the lock screen's clock show this time (44d), so no shot depends on the width of the time
"$nd" nested shell-restart NAGI_CONFIG_DIR="$cfg" NAGI_FIXED_TIME=2026-12-16T19:37:00 >/dev/null
sleep 4

run() { "$nd" nested run "$@"; }
shot() { sleep "${SETTLE:-2}"; "$nd" nested shot "$out/$1.png"; }

shot topbar
for p in audio network bluetooth battery notifications; do
  run nagi panel open "$p"; shot "panel-$p"; run nagi panel close "$p"; sleep 0.5
done
run nagi menu open; shot menu; run nagi menu close; sleep 0.5
run nagi osd volume 60; sleep 0.9; "$nd" nested shot "$out/osd-volume.png"; sleep 2   # 0.9 s: the meter has finished its animation (blockMax 520 ms) and the card has not faded (1.5 s)
run nagi power confirm poweroff; shot dialog-poweroff
sleep 0.5
run nagi lock demo empty; shot lock; run nagi lock demo off
echo "shots in $out"

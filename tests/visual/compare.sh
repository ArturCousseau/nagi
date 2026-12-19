#!/usr/bin/env bash
# Pixel comparison of two folders of shots (tests/visual/shots.sh): the same file name in
# both, ImageMagick `compare -metric AE` (pixels that differ). Prints one line per shot,
# exits 1 if any differs; a diff image goes to <dir-b>/diff-<name>.png.
#   tests/visual/compare.sh <dir-a> <dir-b> [--mask <name|*>:<W>x<H>+<X>+<Y>]…
# --mask blacks out a region in both before comparing (the clocks: they move with time).
# The clocks no longer need a mask: shots.sh freezes them (NAGI_FIXED_TIME). The old regions, for a
# shot made without it: bar 170x30+935+10 (every shot), lock screen 600x220+200+230.
set -uo pipefail
a=${1:?usage: compare.sh <dir-a> <dir-b>}; b=${2:?usage: compare.sh <dir-a> <dir-b>}
shift 2
masks=()
while [[ ${1:-} == --mask ]]; do masks+=("${2:?}"); shift 2; done
bad=0
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
# masked copy of $1 as $2 for the shot named $3
mask() {
  local args=() m
  for m in "${masks[@]}"; do
    [[ ${m%%:*} == "$3" || ${m%%:*} == '*' ]] && args+=(-region "${m#*:}" -fill black -colorize 100 +region)
  done
  magick "$1" "${args[@]}" "$2"
}
for f in "$a"/*.png; do
  n=$(basename "$f"); [[ $n == diff-* ]] && continue
  if [[ ! -f $b/$n ]]; then echo "MISSING  $n"; bad=1; continue; fi
  mask "$f" "$tmp/a.png" "${n%.png}"; mask "$b/$n" "$tmp/b.png" "${n%.png}"
  px=$(compare -metric AE "$tmp/a.png" "$tmp/b.png" "$b/diff-$n" 2>&1 | awk '{print $1}')
  if [[ $px == 0 ]]; then echo "same     $n"; rm -f "$b/diff-$n"; else echo "DIFF     $n  ($px px)"; bad=1; fi
done
exit $bad

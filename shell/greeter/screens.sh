#!/bin/sh
# The greeter's screens, for js/data.js parseProbe (task 41b): the lid, Hyprland's cursor and
# its monitors, apart by lines of "---". $1: a file to read the lid from instead (the demo's
# NAGI_GREETER_LID); else /proc/acpi/button/lid/*/state (no lid: nothing).
if [ -n "${1:-}" ]; then
  lid=$(head -n 1 "$1" 2>/dev/null)
else
  lid=$(cat /proc/acpi/button/lid/*/state 2>/dev/null | head -n 1)
fi
printf 'lid: %s\n---\n' "$lid"
hyprctl cursorpos -j 2>/dev/null
echo
echo ---
hyprctl monitors -j 2>/dev/null

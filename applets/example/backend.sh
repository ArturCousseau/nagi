#!/usr/bin/env bash
# Example backend: CPU usage, as one JSON object per run.
#
# mode "poll" (manifest.json: "mode": "poll", "interval": 5): the host runs this
# script every `interval` seconds and reads ONE JSON object from stdout.
#
# Output: {"cpu": 12}   (percent busy over a 0.5 s window)

set -euo pipefail

read_stat() { awk '/^cpu / { idle = $5 + $6; total = 0; for (i = 2; i <= NF; i++) total += $i; print idle, total }' /proc/stat; }

read -r idle1 total1 < <(read_stat)
sleep 0.5
read -r idle2 total2 < <(read_stat)

awk -v i1="$idle1" -v t1="$total1" -v i2="$idle2" -v t2="$total2" \
  'BEGIN { dt = t2 - t1; busy = dt > 0 ? 100 * (1 - (i2 - i1) / dt) : 0; printf "{\"cpu\": %d}\n", busy + 0.5 }'

# ---------------------------------------------------------------------------
# Alternative: mode "stream" (manifest.json: "mode": "stream", no "interval").
# The host starts this script once and reads one JSON object per LINE for as long
# as it runs. If it exits, the host restarts it (backoff, at most 3× a minute).
# Replace everything above with something like:
#
#   while :; do
#     read -r idle1 total1 < <(read_stat)
#     sleep 5
#     read -r idle2 total2 < <(read_stat)
#     awk -v i1="$idle1" -v t1="$total1" -v i2="$idle2" -v t2="$total2" \
#       'BEGIN { dt = t2 - t1; printf "{\"cpu\": %d}\n", dt > 0 ? 100 * (1 - (i2 - i1) / dt) + 0.5 : 0; fflush() }'
#   done
#
# Event-driven sources fit stream best, e.g. `nmcli monitor | while read -r _; do …; done`.

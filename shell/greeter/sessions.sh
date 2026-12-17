#!/bin/sh
# Every session file of the folders given, each after a record separator and its path, for
# js/data.js. A session whose TryExec isn't there is left out.
for dir in "$@"; do
  for f in "$dir"/*.desktop; do
    [ -r "$f" ] || continue
    try=$(sed -n 's/^TryExec=//p' "$f" | head -n 1)
    [ -z "$try" ] || command -v "$try" >/dev/null 2>&1 || continue
    printf '\036%s\n' "$f"
    cat "$f"
    echo
  done
done

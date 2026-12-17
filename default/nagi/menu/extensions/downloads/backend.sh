#!/usr/bin/env bash
# Menu extension: the files in the downloads folder, newest first, filtered by the query
# (every word somewhere in the name). Contract: docs/agents/menu.md.
#
# $1: {"query": "…", "context": "root" | "list", "limit": 50}
# Folder: $NAGI_DOWNLOADS_DIR (tests), else $XDG_DOWNLOAD_DIR, else the XDG user dir.

set -euo pipefail

input=${1:-'{}'}
query=$(jq -r '.query // ""' <<<"$input")
limit=$(jq -r '.limit // 50' <<<"$input")

dir=${NAGI_DOWNLOADS_DIR:-${XDG_DOWNLOAD_DIR:-}}
if [[ -z $dir ]]; then
  dir=$(xdg-user-dir DOWNLOAD 2>/dev/null || true)
  # xdg-user-dir answers $HOME when none is set: never list the home folder
  [[ -n $dir && ${dir%/} != "${HOME%/}" ]] || dir=$HOME/Downloads
fi
[[ -d $dir ]] || { echo "no folder '$dir'" >&2; exit 1; }
dir=$(realpath -- "$dir")

# "mtime size name", NUL after each: names may hold anything but "/"
find "$dir" -mindepth 1 -maxdepth 1 -type f -not -name '.*' -printf '%T@\t%s\t%f\0' |
  sort -z -t $'\t' -k1,1 -rn |
  LC_ALL=C jq -R -s -c --arg dir "$dir" --arg query "$query" --argjson limit "$limit" '
    def size:
      if . < 1000 then "\(.) B"
      elif . < 999950 then "\((. / 100 | round) / 10) kB"
      elif . < 999950000 then "\((. / 100000 | round) / 10) MB"
      else "\((. / 100000000 | round) / 10) GB" end;
    def when:
      (floor) as $t
      | (if ($t | strflocaltime("%Y")) == (now | floor | strflocaltime("%Y"))
         then $t | strflocaltime("%e %b %H:%M") else $t | strflocaltime("%e %b %Y") end)
      | ltrimstr(" ") | ascii_downcase;
    ($query | ascii_downcase | split(" ") | map(select(. != ""))) as $words
    | split("\u0000") | map(select(. != "") | split("\t")
        | { t: (.[0] | tonumber), size: (.[1] | tonumber), name: (.[2:] | join("\t")) })
    | map(select((.name | ascii_downcase) as $n | all($words[]; . as $w | $n | contains($w))))
    | { items: (.[:$limit] | map({
          id: .name, kind: "file", icon: "file", title: .name, path: ($dir + "/" + .name),
          subtitle: "\(.size | size) · \(.t | when)"
        })) }'

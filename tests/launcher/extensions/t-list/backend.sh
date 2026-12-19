#!/usr/bin/env bash
# a list with sections, detail, drag (file, text, picture), every action type
set -euo pipefail
req=$1
[[ -z ${NAGI_TEST_LOG:-} ]] || jq -c '{command, context, query, filter, action, item}' <<<"$req" >>"$NAGI_TEST_LOG"
context=$(jq -r .context <<<"$req")
if [[ $context == action ]]; then
  case $(jq -r .action <<<"$req") in
    run) jq -nc '{notice: "pong"}' ;;
    stay) jq -nc --arg i "$(jq -r .item <<<"$req")" '{notice: ("did " + $i), close: false}' ;;
    *) echo "no such action" >&2; exit 1 ;;
  esac
  exit 0
fi
filter=$(jq -r .filter <<<"$req")
prefix=$(jq -r '.preferences.prefix // "Item"' <<<"$req")
pic=${NAGI_TEST_PICTURE:-/nonexistent.png}
jq -nc --arg p "$prefix" --arg f "$filter" --arg pic "$pic" --arg dir "$(dirname "$0")" '{items: ([
  { id: "text", title: ($p + " Text"), subtitle: "drag a text", section: "Today", icon: "type",
    accessories: [{text: "Text"}], drag: {text: "hello from the launcher"},
    detail: {text: "hello from the launcher", mono: true, metadata: [{label: "Type", value: "Text"}, {label: "Characters", value: "23"}]},
    actions: [{title: "Copy Text", type: "copy", text: "hello from the launcher"},
              {title: "Stay Open", type: "backend", id: "stay", key: "ctrl e"},
              {title: "Sub List", type: "push", listTitle: "Inside", key: "ctrl l",
               items: [{id: "inner", title: "Inner Item", actions: [{title: "Copy Inner", type: "copy", text: "inner"}]}]}] },
  { id: "file", title: ($p + " File"), subtitle: "drag a file", section: "Today", icon: "file",
    drag: {file: ($dir + "/manifest.json")}, detail: {metadata: [{label: "File", value: "manifest.json"}]},
    actions: [{title: "Open Test Grid", type: "command", command: "t-grid/shots"}] },
  { id: "picture", title: ($p + " Picture"), subtitle: "drag a picture", section: "Earlier", icon: "image",
    drag: {image: $pic}, detail: {image: $pic, metadata: [{label: "Kind", value: "PNG"}]},
    actions: [{title: "Run Something", type: "run", argv: ["true"]},
              {title: "Ask First", type: "run", argv: ["true"], key: "ctrl shift d", confirm: true}] },
  { id: "bad" }
] | map(select($f != "text" or .id == "text")))}'

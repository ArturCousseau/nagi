#!/usr/bin/env bash
# says whether the secret arrived (its length only), and what its argv held
set -euo pipefail
jq -nc --arg n "${#NAGI_SECRET_API_TOKEN}" --arg argv "$*" '{items: [{id: "len", title: ("length " + $n), subtitle: $argv,
  actions: [{title: "Nothing", type: "copy", text: $n}]}]}'

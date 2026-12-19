#!/usr/bin/env bash
# a slow service: answers after NAGI_TEST_SLOW seconds (1.5), logs start and end
set -euo pipefail
q=$(jq -r .query <<<"$1")
[[ -z ${NAGI_TEST_LOG:-} ]] || echo "start $q" >>"$NAGI_TEST_LOG"
sleep "${NAGI_TEST_SLOW:-1.5}"
[[ -z ${NAGI_TEST_LOG:-} ]] || echo "end $q" >>"$NAGI_TEST_LOG"
jq -nc --arg q "$q" '{items: [{id: "r1", title: ("Result for " + $q), actions: [{title: "Copy", type: "copy", text: $q}]}]}'

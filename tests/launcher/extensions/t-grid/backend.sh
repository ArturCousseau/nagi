#!/usr/bin/env bash
set -euo pipefail
pic=${NAGI_TEST_PICTURE:-/nonexistent.png}
jq -nc --arg pic "$pic" '{items: [range(0; 6) | {id: ("s" + tostring), title: ("Today 17:0" + tostring),
  image: $pic, drag: {image: $pic}, actions: [{title: "Copy Name", type: "copy", text: ("s" + tostring)}]}]}'

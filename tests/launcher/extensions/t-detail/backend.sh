#!/usr/bin/env bash
jq -nc '{detail: {text: "A detail view: text over metadata.", metadata: [{label: "Version", value: "1.0"}, {label: "Where", value: "tests"}]}}'

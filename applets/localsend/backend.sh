#!/usr/bin/env bash
# LocalSend: `nagi localsend status --json` (docs/agents/extra-applets.md)
set -euo pipefail
nagi="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)/bin/nagi"
# a failure is in the JSON ("error"): the panel shows it, the applet stays
"$nagi" localsend status --json || true

#!/usr/bin/env bash
# Agents: `nagi agents status --json` (docs/agents/extra-applets.md)
set -euo pipefail
nagi="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)/bin/nagi"
# a failure is in the JSON ("error"): the panel shows it, the applet stays
"$nagi" agents status --json || true

#!/usr/bin/env bash
# Removable media: `nagi media watch` (docs/agents/extra-applets.md)
set -euo pipefail
nagi="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)/bin/nagi"
exec "$nagi" media watch

#!/usr/bin/env bash
# Atalho para o harness offline. Requer Node.js no PATH (o CI já usa Node 24).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$here/deploy-harness.mjs" "$@"

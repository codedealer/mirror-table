#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"
resolve_pi_sync_version

# Stop, don't remove the container or its persistent named volumes.
compose stop ssh

#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

resolve_pi_sync_version
[[ -f "$ORCA_CLIENT_PRIVATE_KEY" ]] || fail "client identity missing: $ORCA_CLIENT_PRIVATE_KEY"
[[ -f "${ORCA_STATE_DIR}/authorized_keys" ]] || fail "run setup.sh before orca-recreate.sh"
[[ -f "${ORCA_STATE_DIR}/ssh-host-keys/ssh_host_ed25519_key" ]] || fail "run setup.sh before orca-recreate.sh"

compose config --quiet
compose up -d --no-build --force-recreate ssh
"${SCRIPT_DIR}/orca-up.sh"

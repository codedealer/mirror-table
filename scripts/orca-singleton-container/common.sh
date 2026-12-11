#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(git -C "${SCRIPT_DIR}/../.." rev-parse --show-toplevel)"

export ORCA_PROJECT_ROOT="$PROJECT_ROOT"
export ORCA_WORKTREE_ROOT="${ORCA_WORKTREE_ROOT:-$(dirname "$PROJECT_ROOT")/mirror-table-worktrees}"
export ORCA_STATE_DIR="${ORCA_STATE_DIR:-$HOME/.local/share/orca/mirror-table}"
export ORCA_SSH_PORT="${ORCA_SSH_PORT:-6223}"
export ORCA_SSH_USER="node"
export ORCA_CLIENT_PRIVATE_KEY="${ORCA_CLIENT_PRIVATE_KEY:-$HOME/.ssh/orca-mirror-table}"
export GH_CONFIG_DIR="${GH_CONFIG_DIR:-$HOME/.config/gh}"
export PNPM_STORE_VOLUME="${PNPM_STORE_VOLUME:-orca-mirror-table-pnpm-store}"

COMPOSE_FILE="${SCRIPT_DIR}/compose.yaml"
COMPOSE_PROJECT_NAME="orca-mirror-table"
KNOWN_HOSTS_FILE="${HOME}/.ssh/known_hosts"
ORCA_LOCAL_CONFIG="${ORCA_LOCAL_CONFIG:-$HOME/.config/orca/mirror-table.env}"

compose() {
  resolve_pnpm_version
  local files=(--file "$COMPOSE_FILE")
  if [[ -n "${ORCA_COMPOSE_OVERLAY:-}" ]]; then
    [[ "$ORCA_COMPOSE_OVERLAY" == /* && -f "$ORCA_COMPOSE_OVERLAY" ]] \
      || fail "ORCA_COMPOSE_OVERLAY must name an absolute existing file: ${ORCA_COMPOSE_OVERLAY}"
    files+=(--file "$ORCA_COMPOSE_OVERLAY")
  fi
  docker compose --project-name "$COMPOSE_PROJECT_NAME" "${files[@]}" "$@"
}

fail() {
  printf '[orca-singleton] ERROR: %s\n' "$*" >&2
  exit 1
}

log() {
  printf '[orca-singleton] %s\n' "$*" >&2
}

resolve_pnpm_version() {
  [[ -n "${PNPM_VERSION:-}" ]] && return
  PNPM_VERSION="$(node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); const m=/^pnpm@([^+]+)$/.exec(p.packageManager || ""); if (!m) process.exit(1); process.stdout.write(m[1])' "${PROJECT_ROOT}/package.json")" \
    || fail "package.json must pin pnpm in packageManager before building the container"
  [[ "$PNPM_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "unsupported pnpm packageManager version: ${PNPM_VERSION}"
  export PNPM_VERSION
  log "using project pnpm version: ${PNPM_VERSION}"
}

# Load trusted user-owned configuration, while exported values take precedence.
_saved_bind_ip="${ORCA_SSH_BIND_IP:-}"
_saved_overlay="${ORCA_COMPOSE_OVERLAY:-}"
if [[ -f "$ORCA_LOCAL_CONFIG" ]]; then
  source "$ORCA_LOCAL_CONFIG"
fi
[[ -z "$_saved_bind_ip" ]] || ORCA_SSH_BIND_IP="$_saved_bind_ip"
[[ -z "$_saved_overlay" ]] || ORCA_COMPOSE_OVERLAY="$_saved_overlay"
[[ -n "${ORCA_SSH_BIND_IP:-}" ]] || fail "set ORCA_SSH_BIND_IP to this host's LAN address, or configure it in ${ORCA_LOCAL_CONFIG}"
export ORCA_SSH_BIND_IP
[[ -z "${ORCA_COMPOSE_OVERLAY:-}" ]] || export ORCA_COMPOSE_OVERLAY

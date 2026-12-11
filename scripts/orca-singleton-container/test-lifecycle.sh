#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/home/.ssh" "$tmp/bin"
cat > "$tmp/config" <<'CONFIG'
ORCA_SSH_BIND_IP='127.0.0.1'
CONFIG
ssh-keygen -q -t ed25519 -N '' -f "$tmp/home/.ssh/orca-mirror-table"
cat > "$tmp/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
set -euo pipefail
args="$*"
if [[ "$1" == volume ]]; then exit 0; fi
if [[ "$1" == port ]]; then printf '%s:%s\n' "$ORCA_SSH_BIND_IP" "$ORCA_SSH_PORT"; exit 0; fi
if [[ "$1" == inspect ]]; then
  format="$3"
  case "$format" in
    *State.Status*) echo running ;;
    *State.Health.Status*) echo healthy ;;
    *pnpm/store*) printf 'volume %s /home/node/.local/share/pnpm/store\n' "$PNPM_STORE_VOLUME" ;;
    *) echo "unexpected docker inspect format: $format" >&2; exit 1 ;;
  esac
  exit 0
fi
if [[ "$1" == compose ]]; then
  case "$args" in
    *'exec -T ssh cat /etc/ssh/host-keys/ssh_host_ed25519_key.pub'*) cat "$ORCA_STATE_DIR/ssh-host-keys/ssh_host_ed25519_key.pub" ;;
    *'config --quiet'*|*'up -d '*|*'stop ssh'*) ;;
    *) echo "unexpected docker compose invocation: $args" >&2; exit 1 ;;
  esac
  exit 0
fi
echo "unexpected docker invocation: $args" >&2
exit 1
DOCKER
cat > "$tmp/bin/ssh" <<'SSH'
#!/usr/bin/env bash
exit 0
SSH
cat > "$tmp/bin/pi-sync" <<'PI_SYNC'
#!/usr/bin/env bash
echo called >> "$PI_SYNC_CALL_LOG"
exit 99
PI_SYNC
chmod +x "$tmp/bin/"*
export HOME="$tmp/home" ORCA_LOCAL_CONFIG="$tmp/config"
export ORCA_WORKTREE_ROOT="$tmp/worktrees" ORCA_SSH_BIND_IP=127.0.0.1 ORCA_SSH_PORT=6223
export ORCA_CLIENT_PRIVATE_KEY="$tmp/home/.ssh/orca-mirror-table"
export PATH="$tmp/bin:$PATH"
export PI_SYNC_CALL_LOG="$tmp/pi-sync-called"
# No personal state, GitHub credentials, gitconfig, or Pi Sync installation exists here.
bash "$SCRIPT_DIR/setup.sh"
bash "$SCRIPT_DIR/orca-down.sh"
bash "$SCRIPT_DIR/orca-recreate.sh"
[[ ! -e "$PI_SYNC_CALL_LOG" ]] || { echo 'lifecycle called pi-sync unexpectedly' >&2; exit 1; }
printf 'Generic setup, stop, and recreate completed without personal Pi/Pi Sync state.\n'

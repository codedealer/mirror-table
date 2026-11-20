#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

[[ -f "$ORCA_CLIENT_PRIVATE_KEY" ]] || fail "client identity missing: $ORCA_CLIENT_PRIVATE_KEY"
[[ -f "${ORCA_STATE_DIR}/authorized_keys" ]] || fail "run setup.sh before orca-up.sh"
[[ -f "${ORCA_STATE_DIR}/ssh-host-keys/ssh_host_ed25519_key" ]] || fail "run setup.sh before orca-up.sh"
resolve_pi_sync_version
compose config --quiet

# Starting is deliberately separate from building/recreating. This preserves
# the same container and named cache when Orca reconnects.
compose up -d --no-build --no-recreate ssh
container="orca-mirror-table-dev"

for attempt in $(seq 1 60); do
  status="$(docker inspect --format '{{.State.Status}}' "$container" 2>/dev/null || true)"
  if [[ "$status" == running ]]; then
    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container")"
    [[ "$health" == healthy ]] && break
  elif [[ -n "$status" && "$status" != created ]]; then
    fail "container entered unexpected state '$status'; inspect: docker logs $container"
  fi
  sleep 1
done
[[ "$(docker inspect --format '{{.State.Health.Status}}' "$container")" == healthy ]] \
  || fail "container did not become healthy; inspect: docker logs $container"

published="$(docker port "$container" 22/tcp | head -n1)"
[[ "$published" == "${ORCA_SSH_BIND_IP}:${ORCA_SSH_PORT}" ]] \
  || fail "unexpected SSH publish '$published' (expected ${ORCA_SSH_BIND_IP}:${ORCA_SSH_PORT})"

cache_mount="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/home/node/.local/share/pnpm/store"}}{{.Type}} {{.Name}} {{.Destination}}{{end}}{{end}}' "$container")"
[[ "$cache_mount" == "volume ${PNPM_STORE_VOLUME} /home/node/.local/share/pnpm/store" ]] \
  || fail "pnpm cache mount is not the expected named volume: '$cache_mount'"

# Read the server public key from the running container (trusted Docker
# runtime), compare it with persistent host state, then pin only that exact key.
host_pub="$(compose exec -T ssh cat /etc/ssh/host-keys/ssh_host_ed25519_key.pub | tr -d '\r')"
expected_pub="$(cat "${ORCA_STATE_DIR}/ssh-host-keys/ssh_host_ed25519_key.pub")"
[[ "$(awk '{print $1, $2}' <<<"$host_pub")" == "$(awk '{print $1, $2}' <<<"$expected_pub")" ]] \
  || fail "container host key differs from persistent host state; refusing to trust it"

mkdir -p "$(dirname "$KNOWN_HOSTS_FILE")"
chmod 700 "$(dirname "$KNOWN_HOSTS_FILE")"
touch "$KNOWN_HOSTS_FILE"
chmod 600 "$KNOWN_HOSTS_FILE"
endpoint="[${ORCA_SSH_BIND_IP}]:${ORCA_SSH_PORT}"
existing="$(ssh-keygen -F "$endpoint" -f "$KNOWN_HOSTS_FILE" 2>/dev/null || true)"
existing_keys="$(awk '!/^#/ && NF >= 3 { print $2, $3 }' <<<"$existing")"
expected_id="$(awk '{print $1, $2}' <<<"$host_pub")"
if [[ -n "$existing_keys" ]]; then
  while IFS= read -r known_key; do
    [[ "$known_key" == "$expected_id" ]] \
      || fail "host-key mismatch for ${endpoint}; inspect the existing pin before any deliberate rotation"
  done <<<"$existing_keys"
else
  printf '%s %s\n' "$endpoint" "$host_pub" >> "$KNOWN_HOSTS_FILE"
  log "pinned the Docker-verified host key for ${endpoint} in ${KNOWN_HOSTS_FILE}"
fi

remote_check="$(printf 'project_root=%q; worktree_root=%q; export project_root worktree_root; %s' "$PROJECT_ROOT" "$ORCA_WORKTREE_ROOT" 'set -eu
   printf "SSH user: "; id
   test "${ORCA_CLI_COMMAND:-}" = orca || { printf "ORCA_CLI_COMMAND is unset or incorrect: %s\\n" "${ORCA_CLI_COMMAND:-<unset>}" >&2; exit 1; }
   test "${ORCA_SINGLETON_CONTAINER:-}" = true || { printf "ORCA_SINGLETON_CONTAINER is unset or incorrect: %s\\n" "${ORCA_SINGLETON_CONTAINER:-<unset>}" >&2; exit 1; }
   test "${PI_CODING_AGENT_DIR:-}" = /home/node/.pi/agent || { printf "PI_CODING_AGENT_DIR is unset or incorrect: %s\\n" "${PI_CODING_AGENT_DIR:-<unset>}" >&2; exit 1; }
   test "${PI_SYNC_REPO_DIR:-}" = /home/node/.pi-sync/setup || { printf "PI_SYNC_REPO_DIR is unset or incorrect: %s\\n" "${PI_SYNC_REPO_DIR:-<unset>}" >&2; exit 1; }
   cd "$project_root"
   printf "Project root: "; git rev-parse --show-toplevel
   test -w "$project_root"
   test -w "$worktree_root" || { printf "Linked-worktree parent is not writable: %s\\n" "$worktree_root" >&2; exit 1; }
   printf "Tools:"
   for tool in git node pnpm pi pi-sync gh make g++ python3; do command -v "$tool"; done
   global_bin_dir=/home/node/.local/share/pnpm/bin
   case ":$PATH:" in *":$global_bin_dir:"*) ;; *) printf "pnpm global bin directory is not in PATH: %s\\n" "$global_bin_dir" >&2; exit 1 ;; esac
   test "$(pnpm config get global-bin-dir)" = "$global_bin_dir" || { printf "pnpm global-bin-dir is incorrect: %s\\n" "$(pnpm config get global-bin-dir)" >&2; exit 1; }
   command -v pi >/dev/null || { printf "Pi is not available in PATH\\n"; exit 1; }
   test -d "$PI_CODING_AGENT_DIR" || { printf "Pi agent directory is missing: %s\\n" "$PI_CODING_AGENT_DIR" >&2; exit 1; }
   test -w /home/node/.config || { printf "User config directory is not writable: /home/node/.config\\n" >&2; exit 1; }
   test -d "$PI_SYNC_REPO_DIR/.git" || test -f "$PI_SYNC_REPO_DIR/.git" || { printf "Pi Sync setup checkout is not mounted: %s\\n" "$PI_SYNC_REPO_DIR" >&2; exit 1; }
   printf "Node: "; node --version
   printf "pnpm: "; pnpm --version
   printf "Pi: "; pi --version
   printf "Pi Sync: "; pi-sync --version
   expected_store_dir=/home/node/.local/share/pnpm/store
   test "${PNPM_CONFIG_STORE_DIR:-}" = "$expected_store_dir" || { printf "PNPM_CONFIG_STORE_DIR is unset or incorrect: %s\\n" "${PNPM_CONFIG_STORE_DIR:-<unset>}" >&2; exit 1; }
   configured_store_dir="$(pnpm config get store-dir)"
   test "$configured_store_dir" = "$expected_store_dir" || { printf "pnpm effective store-dir is incorrect: %s\\n" "$configured_store_dir" >&2; exit 1; }
   store_path="$(pnpm store path)"
   case "$store_path" in
     "$expected_store_dir"/*) ;;
     *) printf "pnpm store is outside the named cache volume: %s\\n" "$store_path" >&2; exit 1 ;;
   esac
   mkdir -p "$store_path"
   cache_probe="$store_path/.orca-cache-probe-$$"
   : > "$cache_probe"
   test -f "$cache_probe"
   rm "$cache_probe"
   printf "pnpm store dir: %s\\npnpm store path: %s (named volume write probe passed)\\n" "$configured_store_dir" "$store_path"
   printf "Pi Sync status (no fetch):\\n"
   pi-sync status --no-fetch --repo "$PI_SYNC_REPO_DIR" --agent-dir "$PI_CODING_AGENT_DIR"
   printf "Pi Sync plan (no fetch):\\n"
   pi-sync plan --no-fetch --repo "$PI_SYNC_REPO_DIR" --agent-dir "$PI_CODING_AGENT_DIR"
   gh auth status >/dev/null
   printf "GitHub CLI authentication: available (read-only host config)\\n"
   printf "llama-swap: "; getent hosts llama-swap')"
ssh -i "$ORCA_CLIENT_PRIVATE_KEY" \
  -p "$ORCA_SSH_PORT" \
  -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$KNOWN_HOSTS_FILE" \
  -o BatchMode=yes \
  "${ORCA_SSH_USER}@${ORCA_SSH_BIND_IP}" \
  "$remote_check"

fingerprint="$(ssh-keygen -lf "${ORCA_STATE_DIR}/ssh-host-keys/ssh_host_ed25519_key.pub" | awk '{print $2}')"
printf '\nOrca direct SSH target is ready:\n'
printf '  Host: %s\n  Port: %s/TCP\n  Username: %s\n  Project root: %s\n' \
  "$ORCA_SSH_BIND_IP" "$ORCA_SSH_PORT" "$ORCA_SSH_USER" "$PROJECT_ROOT"
printf '  Client identity: %s\n  Host-key fingerprint: %s\n' \
  "$ORCA_CLIENT_PRIVATE_KEY" "$fingerprint"
printf '  Add a direct SSH target in the paired Orca client UI; do not add a relay hop.\n'

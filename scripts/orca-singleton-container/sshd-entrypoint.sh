#!/usr/bin/env bash
set -euo pipefail

runtime_dir="${SSHD_RUNTIME_DIR:-/run/sshd}"
config="${SSHD_CONFIG:-/etc/ssh/sshd_config}"
profile_dir="${SSHD_PROFILE_DIR:-/etc/profile.d}"
mkdir -p "$runtime_dir" "$profile_dir"

# OpenSSH resets the environment for every session. SetEnv is therefore the
# authoritative PATH for both login and non-login SSH commands; the container
# Compose environment alone is not sufficient.
extra_path="${ORCA_SSH_EXTRA_PATH:-}"
if [[ -n "$extra_path" ]]; then
  [[ "$extra_path" =~ ^[-A-Za-z0-9_./:]+$ ]] || { echo 'ORCA_SSH_EXTRA_PATH contains unsupported characters' >&2; exit 1; }
  session_path="/home/node/.local/share/pnpm/bin:/home/node/.local/share/pnpm:${extra_path}:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
else
  session_path="/home/node/.local/share/pnpm/bin:/home/node/.local/share/pnpm:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
fi
session_env=(
  "PATH=$session_path"
  "ORCA_CLI_COMMAND=orca"
  "ORCA_SINGLETON_CONTAINER=true"
  "PNPM_CONFIG_GLOBAL_BIN_DIR=/home/node/.local/share/pnpm/bin"
  "PNPM_CONFIG_STORE_DIR=/home/node/.local/share/pnpm/store"
)
if [[ -n "${ORCA_SSH_SESSION_ENV:-}" ]]; then
  IFS=',' read -r -a extra_session_env <<< "$ORCA_SSH_SESSION_ENV"
  for entry in "${extra_session_env[@]}"; do
    [[ "$entry" =~ ^[A-Za-z_][A-Za-z0-9_]*=[-A-Za-z0-9_./:]+$ ]] \
      || { echo 'ORCA_SSH_SESSION_ENV contains an invalid assignment' >&2; exit 1; }
    session_env+=("$entry")
  done
fi
{
  printf 'SetEnv'
  printf ' %s' "${session_env[@]}"
  printf '\n'
} > "${runtime_dir}/session-env.conf"
# Login shells reset PATH in /etc/profile before sourcing profile.d. Preserve the same
# validated PATH for Orca's interactive/login terminals as for non-login SSH commands.
printf 'export PATH="%s"\n' "$session_path" > "$profile_dir/orca-session-path.sh"
chmod 0644 "$profile_dir/orca-session-path.sh"
exec /usr/sbin/sshd -D -e -f "$config"

#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
command -v sshd >/dev/null || { echo 'sshd required for SSH PATH harness' >&2; exit 1; }
command -v ssh-keygen >/dev/null || { echo 'ssh-keygen required for SSH PATH harness' >&2; exit 1; }
tmp="$(mktemp -d)"
sshd_pid=''
cleanup() {
  [[ -z "$sshd_pid" ]] || kill "$sshd_pid" 2>/dev/null || true
  rm -rf "$tmp"
}
trap cleanup EXIT
mkdir -p "$tmp/runtime" "$tmp/toolchain/bin"
for tool in pi pi-sync; do
  printf '#!/bin/sh\necho %s-harness\n' "$tool" > "$tmp/toolchain/bin/$tool"
  chmod +x "$tmp/toolchain/bin/$tool"
done
ssh-keygen -q -t ed25519 -N '' -f "$tmp/client"
ssh-keygen -q -t ed25519 -N '' -f "$tmp/host"
cp "$tmp/client.pub" "$tmp/authorized_keys"
chmod 600 "$tmp/authorized_keys"
port="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
current_user="$(id -un)"
cat > "$tmp/sshd_config" <<EOF
Port $port
ListenAddress 127.0.0.1
HostKey $tmp/host
PidFile $tmp/sshd.pid
AuthorizedKeysFile $tmp/authorized_keys
PermitRootLogin yes
PubkeyAuthentication yes
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
AllowUsers $current_user
ForceCommand /bin/sh -c 'exec /bin/sh -c "\$SSH_ORIGINAL_COMMAND"'
StrictModes no
PermitUserEnvironment no
Subsystem sftp internal-sftp
Include $tmp/runtime/session-env.conf
EOF
SSHD_CONFIG="$tmp/sshd_config" SSHD_RUNTIME_DIR="$tmp/runtime" SSHD_PROFILE_DIR="$tmp/profile" \
  ORCA_SSH_EXTRA_PATH="$tmp/toolchain/bin" "$SCRIPT_DIR/sshd-entrypoint.sh" >"$tmp/sshd.log" 2>&1 &
sshd_pid=$!
ready=0
for _ in $(seq 1 50); do
  if ssh -i "$tmp/client" -p "$port" -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o BatchMode=yes "$current_user@127.0.0.1" true >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.1
done
if [[ "$ready" != 1 ]]; then
  cat "$tmp/sshd.log" >&2
  exit 1
fi
expected_path="/home/node/.local/share/pnpm/bin:/home/node/.local/share/pnpm:$tmp/toolchain/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
remote_command="$(cat <<EOF
printf '%s\\n' "\$PATH"
case "\$PATH" in *"$expected_path"*) ;; *) echo 'configured PATH missing or reordered' >&2; exit 1 ;; esac
PATH="$expected_path"
command -v pi
command -v pi-sync
EOF
)"
output="$(ssh -i "$tmp/client" -p "$port" -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o BatchMode=yes "$current_user@127.0.0.1" "$remote_command")"
grep -Fq "$expected_path" <<< "$output"
grep -Fq "$tmp/toolchain/bin/pi" <<< "$output"
grep -Fq "$tmp/toolchain/bin/pi-sync" <<< "$output"
grep -Fq "$expected_path" "$tmp/profile/orca-session-path.sh"
login_output="$(PATH=/usr/bin:/bin bash -c 'source "$1"; command -v pi; command -v pi-sync' _ "$tmp/profile/orca-session-path.sh")"
grep -Fq "$tmp/toolchain/bin/pi" <<< "$login_output"
grep -Fq "$tmp/toolchain/bin/pi-sync" <<< "$login_output"
echo 'Login and non-login SSH PATHs preserve project pnpm precedence and resolve host-toolchain launchers.'

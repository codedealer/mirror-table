# Orca singleton container

This project uses one persistent development container reached directly by SSH from the paired Orca client over the LAN. Orca's own suite manages its remote runtime and deployment after the target is added; this setup does not install `orca-relay`, run `orca serve`, or create one container per worktree.

Only SSH is published by Docker. Application ports are discovered and forwarded by Orca's current remote workflow rather than being opened on the host or LAN. Start the app from its selected checkout with `pnpm dev` after dependencies are installed.

## Host-local configuration

The host's LAN address is not stored in this repository. Before running the scripts, set `ORCA_SSH_BIND_IP` in the shell or keep it in the existing user-owned config outside the checkout:

```bash
mkdir -p ~/.config/orca
chmod 700 ~/.config/orca
printf "ORCA_SSH_BIND_IP='%s'\n" '<HOST_LAN_IP>' > ~/.config/orca/mirror-table.env
chmod 600 ~/.config/orca/mirror-table.env
```

Replace `<HOST_LAN_IP>` with the address reachable from the paired client. The scripts load this file only when `ORCA_SSH_BIND_IP` is not already exported. Do not commit the real address or add it to tracked documentation. The SSH endpoint defaults to TCP port `6223` and may be changed with `ORCA_SSH_PORT` (6000–9999). Reserve the address in DHCP or update the host-local config if it changes.

The existing host-side persistent state is reused: the client identity defaults to `~/.ssh/orca-mirror-table`, the server host key and authorized public keys are under `~/.local/share/orca/mirror-table`, and the named package cache is `orca-mirror-table-pnpm-store`. `setup.sh` is idempotent and preserves existing keys; it never copies a private key into the image or repository. Do not replace a host key on a mismatch.

## Lifecycle

Run these from the primary checkout:

```bash
bash scripts/orca-singleton-container/setup.sh
bash scripts/orca-singleton-container/build.sh
bash scripts/orca-singleton-container/orca-recreate.sh
```

`build.sh` reads this project’s `minimumReleaseAge`, installs the exact pnpm version pinned in `package.json`, and pins the container's Pi Sync CLI to the exact version installed on the host. The Pi Sync CLI is installed in the container user's own executable environment; it is not copied from the host. The image contains Node 24, pnpm, Pi, Pi Sync, Git/GitHub CLI, OpenSSH, Python 3, and the project's required native build tools. It does not contain this checkout's application dependencies.

`orca-recreate.sh` explicitly replaces the container with the newly built image while preserving the persistent host keys, bind mounts, and named pnpm cache, then verifies the direct SSH route. This will disconnect any existing remote Orca session. `orca-up.sh` only starts the existing container without building or recreating it. `orca-down.sh` uses Compose `stop` and preserves the container and volumes. Never use `docker compose down -v` for this setup.

The linked-worktree parent is `../mirror-table-worktrees`, mounted at the same absolute path inside the container as on the host so Git worktree metadata resolves correctly. Each worktree keeps its own dependencies, `.env`, generated state, and app key. Install dependencies separately in each checkout:

```bash
cd /path/to/that/checkout
pnpm install --frozen-lockfile
```

Do not copy or share `node_modules` between worktrees. This project uses external Firebase/Google credentials; decide whether worktrees may share those credentials/data before enabling setup hooks or running parallel application tasks.

## Pi and Pi Sync state

The container uses the same host state rather than a per-container copy:

| Host resource | Container destination | Access / purpose |
|---|---|---|
| `~/.pi` | `/home/node/.pi` | Read/write full Pi configuration and agent state |
| `~/.agents` | `/home/node/.agents` | Read/write shared agent skills/state |
| `~/.pi-sync/setup` (including `.git`) | `/home/node/.pi-sync/setup` | Read/write authoritative Pi Sync setup checkout |
| `~/.config/gh` or `GH_CONFIG_DIR` | `/home/node/.config/gh` | Read-only GitHub CLI authentication/config |
| `~/.gitconfig` | `/home/node/.gitconfig` | Read-only Git identity/config |
| Main checkout and linked-worktree parent | Same absolute paths | Read/write project and worktrees |
| Host SSH state | `/home/node/.ssh/authorized_keys`, `/etc/ssh/host-keys` | Read-only client public keys and persistent server key |
| Named pnpm store | `/home/node/.local/share/pnpm/store` | Shared package-download cache only |

The image keeps `/home/node/.config` writable for per-user extension state; only the `gh` subdirectory is bind-mounted read-only.
Non-login SSH sessions receive `PI_CODING_AGENT_DIR=/home/node/.pi/agent` and `PI_SYNC_REPO_DIR=/home/node/.pi-sync/setup`. The Pi Sync checkout, its `.git` metadata, and the agent directory's `.pi-sync` baseline/backups are shared with the host. `orca-up.sh` checks `pi-sync status --no-fetch` and `pi-sync plan --no-fetch` as the actual SSH user. These are inspection-only: setup never runs `pull`, `apply`, `sync`, `push`, bootstrap, or prune operations. Since the agent-directory path differs inside the container, compare the status actions, conflicts, stale resources, and summary; the `agentDirectory` field is expected to contain the container path.

Package downloads use the persistent `orca-mirror-table-pnpm-store` volume, and pnpm is configured to use that exact path. Per-worktree dependency directories remain isolated. The image and SSH environment keep pnpm's global executable directory on `PATH` for non-login commands. No Docker socket, app database, or project `.env` is mounted.

The Compose network maps the Pi model endpoint hostname `llama-swap` to the Docker host gateway and excludes it from proxy routing. The container does not run a model server.

## Orca client handoff

After the container is running, add a direct remote SSH target in the paired Orca client's UI using the endpoint, username `node`, project root, and client identity path printed by `orca-recreate.sh`. Verify/pin the persistent server host key using the printed SHA256 fingerprint. The script obtains the public key through the trusted Docker runtime and pins that exact key; it does not trust `ssh-keyscan` output.

Target creation and Orca's remote runtime deployment are handled in Orca's own suite, not by these scripts. Once the target is connected, import/set up this project once on the SSH target and reuse that setup for its worktrees. Do not add a relay hop.

Only TCP on the configured SSH address and port is published. Configure the host/Windows/Hyper-V firewall to allow SSH only from the trusted LAN; these scripts do not create firewall rules. A successful host-side SSH check proves local publication only, not reachability from another LAN device. Do not treat the target as connected until the paired Orca client confirms it.

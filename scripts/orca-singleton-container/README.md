# Orca singleton container

This project uses one persistent development container reached directly by SSH from the paired Orca client over the LAN. The image contains the project toolchain and SSH support; Orca manages its own remote runtime after a target is added. Only SSH is published by Docker, while application ports are forwarded by Orca.

## Host-local configuration

The host's LAN address and any machine-specific Compose overlay belong in user-owned configuration outside this checkout:

```bash
mkdir -p ~/.config/orca
chmod 700 ~/.config/orca
cat > ~/.config/orca/mirror-table.env <<'EOF'
ORCA_SSH_BIND_IP='<HOST_LAN_IP>'
EOF
chmod 600 ~/.config/orca/mirror-table.env
```

Replace the placeholder with the host address reachable from the paired client. Never commit the real endpoint. The SSH endpoint defaults to TCP port `6223` and can be changed with `ORCA_SSH_PORT` (6000–9999). An optional machine-local Compose overlay can be selected with `ORCA_COMPOSE_OVERLAY=/absolute/path/to/compose.yaml`; it is not enabled by default.

The client identity defaults to `~/.ssh/orca-mirror-table`; persistent server keys and authorized keys live under `~/.local/share/orca/mirror-table`. The named pnpm download cache is `orca-mirror-table-pnpm-store`. The setup script preserves existing keys and never copies a private key into the image or repository.

## Lifecycle

From the primary checkout:

```bash
bash scripts/orca-singleton-container/setup.sh
bash scripts/orca-singleton-container/build.sh
bash scripts/orca-singleton-container/orca-recreate.sh
```

`build.sh` installs the project-pinned pnpm version and uses the project's `minimumReleaseAge`. The image includes Node, project pnpm, Git/GitHub CLI, OpenSSH, Python, and build tools; it does not depend on a particular operator's agent installation. `orca-up.sh` starts the existing container without rebuilding it. `orca-recreate.sh` explicitly replaces the container; this disconnects existing SSH sessions. `orca-down.sh` stops the container and preserves named volumes. Never use `docker compose down -v` for this setup.

The linked-worktree parent is `../mirror-table-worktrees`, mounted at the same absolute path inside the container so Git metadata resolves correctly. Keep dependencies, `.env`, generated state, and app keys isolated per checkout; install dependencies in each worktree using `pnpm install --frozen-lockfile`.

The project pnpm download store is a named volume mounted at `/home/node/.local/share/pnpm/store`, and pnpm is configured to use that path. The Compose network maps `llama-swap` to the Docker host gateway for model endpoint access. The container does not run a model server and does not mount a Docker socket or project `.env`.

## Orca client handoff

After the container is running, add a direct remote SSH target in the paired Orca client's UI using the endpoint, username `node`, project root, and client identity path printed by `orca-recreate.sh`. Verify/pin the persistent server host key using the printed SHA256 fingerprint. The script obtains the public key through the trusted Docker runtime and pins that exact key; it does not trust `ssh-keyscan` output.

Target creation and Orca's remote runtime deployment are handled in Orca's own suite, not by these scripts. Once connected, register the project on the SSH target once and reuse that setup for its worktrees. Do not add a relay hop.

Only TCP on the configured SSH address and port is published. Configure host/Windows/Hyper-V firewall ingress for SSH from the trusted LAN; these scripts do not create firewall rules. A successful host-side SSH check proves local publication only, not reachability from another LAN device. Do not treat the target as connected until the paired Orca client confirms it.

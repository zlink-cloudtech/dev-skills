# Dev Sandbox — Docker E2E Environment (Core)

## Contents

- [When to Use](#when-to-use)
- [Design Goals](#design-goals)
- [Entry Script](#entry-script)
- [Five-Phase Flow](#five-phase-flow)
- [Content-Hash Image Cache](#content-hash-image-cache)
- [sandbox/Dockerfile](#sandboxdockerfile)
- [Container Entrypoint](#container-entrypoint)
- [Volume Mounts & Docker Run](#volume-mounts--docker-run)
- [Cleanup (trap EXIT)](#cleanup-trap-exit)
- [Key Decisions](#key-decisions)
- [Use Cases](#use-cases)

## When to Use

Apply when **any CLI project** needs an isolated, reproducible test environment: globally
installed CLI, bash/PowerShell completion testing, interactive UX validation — all without
polluting the host system.

> **Backend registry** (start local registry, seed skills, upload/download/list e2e)
> is a separate extension — see [tier2-sandbox-registry.md](tier2-sandbox-registry.md).
>
> **Helm/K8s validation** (kind cluster, kubeconfig injection, air-gap binary support)
> requires the registry extension first — see [tier2-sandbox-kind.md](tier2-sandbox-kind.md).

## Design Goals

| Goal | Implementation |
|------|---------------|
| Clean install fidelity | Global CLI install inside Docker (not `node src/index.ts`) |
| Content-hash cache | Image tag = `mytool-sandbox:<tgz-sha256[:12]>`; skip rebuild if CLI unchanged |
| Zero pollution | All temp files cleaned up on exit via EXIT trap |
| Local artifacts | Auto-mount `skills.local/` volume; consistent path inside container |
| Completion testable | `bash-completion` + `eval "$(mytool completion bash)"` inside container |

## Entry Script

```bash
./sandbox/sandbox.sh              # build + enter sandbox
./sandbox/sandbox.sh --no-build   # skip pnpm build (reuse dist/)
```

Recommended pnpm aliases in root `package.json`:

```json
{
  "sandbox": "bash sandbox/sandbox.sh",
  "sandbox:nb": "bash sandbox/sandbox.sh --no-build"
}
```

## Five-Phase Flow

```
Phase 1: pnpm build (cli)                    [--no-build skips]
Phase 2: npm pack → cli.tgz, compute sha256[:12] as image tag
Phase 3: Compute image tag + write placeholder stubs
Phase 4: Docker build (only on cache miss)
Phase 5: docker run -it — mount project dirs + inject env vars
```

> Registry phases (start backend, seed skills) are added by [tier2-sandbox-registry.md](tier2-sandbox-registry.md).

## Content-Hash Image Cache

```bash
TGZ_HASH=$(sha256sum "$TGZ_PATH" | awk '{print $1}' | head -c 12)
IMAGE_TAG="mytool-sandbox:${TGZ_HASH}"

if docker image inspect "$IMAGE_TAG" > /dev/null 2>&1; then
  echo "Docker image up-to-date — skipping build."
else
  cp "$TGZ_PATH" sandbox/"$TGZ_NAME"   # copy into Docker build context
  docker build --build-arg "TGZ_NAME=$TGZ_NAME" \
    -f sandbox/Dockerfile -t "$IMAGE_TAG" sandbox/
  rm -f sandbox/"$TGZ_NAME"
fi

# Keep only latest 3 sandbox images to prevent unbounded disk growth
mapfile -t OLD_IMAGES < <(
  docker images --format '{{.Repository}}:{{.Tag}} {{.CreatedAt}}' \
    | grep '^mytool-sandbox:' | grep -v "^${IMAGE_TAG} " \
    | sort -k2 -r | tail -n +4 | awk '{print $1}'
)
[[ ${#OLD_IMAGES[@]} -gt 0 ]] && docker rmi "${OLD_IMAGES[@]}" > /dev/null 2>&1 || true
```

## sandbox/Dockerfile

```dockerfile
FROM node:20-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       bash-completion ca-certificates curl jq \
    && rm -rf /var/lib/apt/lists/*

# Install PowerShell (Microsoft package repository)
RUN curl -sSL "https://packages.microsoft.com/config/debian/12/packages-microsoft-prod.deb" \
      -o /tmp/packages-microsoft-prod.deb \
    && dpkg -i /tmp/packages-microsoft-prod.deb \
    && rm /tmp/packages-microsoft-prod.deb \
    && apt-get update \
    && apt-get install -y --no-install-recommends powershell \
    && rm -rf /var/lib/apt/lists/*

# ── Placeholder COPY for kind-mode tool binaries ──────────────────────
# sandbox.sh always writes __kubectl_local/__helm_local into the build context
# (as empty files in default mode) so COPY never fails.
ARG KIND_MODE=false
COPY __kubectl_local /tmp/__kubectl_local
COPY __helm_local    /tmp/__helm_local
RUN if [ "$KIND_MODE" = "true" ]; then ...; fi \
    && rm -f /tmp/__kubectl_local /tmp/__helm_local
# (see tier2-sandbox-kind.md for the full KIND_MODE install block)

ARG TGZ_NAME
COPY ${TGZ_NAME} /tmp/mytool.tgz
RUN npm install -g /tmp/mytool.tgz && rm /tmp/mytool.tgz

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
WORKDIR /workspace
ENTRYPOINT ["/entrypoint.sh"]
```

## Container Entrypoint

**Single source of truth.** The entrypoint adapts to all modes via env vars injected by
`docker run`. Extensions do not duplicate this section — they only add env vars to the
`docker run` call (see [docker run additions](#volume-mounts--docker-run) below).

```bash
#!/usr/bin/env bash

# ── Bash profile ──
cat > ~/.bashrc << 'RCEOF'
source /usr/share/bash-completion/bash_completion 2>/dev/null || true
eval "$(mytool completion bash)" 2>/dev/null || true
export PS1='\[\e[32m\][sandbox]\[\e[0m\] \w \$ '
RCEOF

# ── PowerShell profile ──
mkdir -p ~/.config/powershell
cat > ~/.config/powershell/Microsoft.PowerShell_profile.ps1 << 'PSEOF'
try { Invoke-Expression ((& mytool completion powershell 2>$null) | Out-String) } catch {}
PSEOF

# ── Welcome banner ──
VERSION=$(mytool --version 2>/dev/null | head -1 || echo "unknown")
# KUBECTL_VER / HELM_VER: show version if tool present, else show mode hint.
# command -v guard keeps CLI-only images from printing a confusing error.
KUBECTL_VER=$(command -v kubectl > /dev/null 2>&1 \
  && kubectl version --client --output=yaml 2>/dev/null | grep 'gitVersion' | head -1 | awk '{print $2}' \
  || echo "n/a (default mode)")
HELM_VER=$(command -v helm > /dev/null 2>&1 \
  && helm version --short 2>/dev/null \
  || echo "n/a (default mode)")

cat <<EOF

=== mytool sandbox (${SANDBOX_MODE:-docker}) ===
  version  : ${VERSION}
EOF

# SANDBOX_PORT is injected by the registry extension; omit registry lines in CLI-only mode.
if [[ -n "${SANDBOX_PORT:-}" ]]; then
  cat <<EOF
  registry : http://localhost:${SANDBOX_PORT}
  token    : sandbox-dev-token
EOF
fi

cat <<EOF
  kubectl  : ${KUBECTL_VER}
  helm     : ${HELM_VER}
  workdir  : /workspace

  mytool <TAB><TAB>                     test completion
  ls skills.local/                      browse project-local skills
  pwsh                                  enter PowerShell (completions auto-loaded)
EOF

# Registry hints: shown only when a registry is available (SANDBOX_PORT injected).
if [[ -n "${SANDBOX_PORT:-}" ]]; then
  cat <<EOF
  mytool list                           list seeded skills
  mytool download <author>/<name>       install a skill
  mytool upload /fixtures/mock-skill    test skill upload
  mytool installed                      show installed skills
EOF
fi

# Kind-mode hints: shown only when running with --kind (SANDBOX_MODE contains "kind").
if [[ "${SANDBOX_MODE:-}" == *kind* ]]; then
  cat <<EOF
  kubectl get pods                      list cluster pods
  helm list                             show installed Helm releases
EOF
fi

cat <<EOF

  Type 'exit' to quit
=======================================

EOF
exec bash -i
```

## Volume Mounts & Docker Run

**Core call** (CLI-only). Extensions append flags/env-vars; they do not rewrite this block.

```bash
DOCKER_VOLS=()
[[ -d "$REPO_ROOT/tests/fixtures/mock-skill" ]] && \
  DOCKER_VOLS+=("--volume" "$REPO_ROOT/tests/fixtures/mock-skill:/fixtures/mock-skill:ro")
[[ -d "$REPO_ROOT/skills.local" ]] && \
  DOCKER_VOLS+=("--volume" "$REPO_ROOT/skills.local:/workspace/skills.local:ro")

docker run -it --rm \
  "${DOCKER_VOLS[@]}" \
  # ── registry ext adds ──────────────────────────────────
  # --network=host
  # --env "MYTOOL_REGISTRY=http://localhost:$SANDBOX_PORT"
  # --env "MYTOOL_TOKEN=$SANDBOX_TOKEN"
  # --env "SANDBOX_PORT=$SANDBOX_PORT"
  # --env "SANDBOX_MODE=$SANDBOX_MODE_LABEL"
  # ── kind ext adds (after registry additions) ───────────
  # "${KUBECONFIG_ENV[@]}"
  # (--volume "$KUBECONFIG_TMP:/root/.kube/config:ro" inside DOCKER_VOLS)
  "$IMAGE_TAG" || true
```

> `|| true` ensures `sandbox.sh` always exits with code 0 after the interactive session
> ends, regardless of the exit code of the last command the user ran inside the container.
> Without this, a failed command before `exit` causes npm to report an `ELIFECYCLE` error.

See [tier2-sandbox-registry.md](tier2-sandbox-registry.md) and
[tier2-sandbox-kind.md](tier2-sandbox-kind.md) for the concrete values of each addition.

## Cleanup (trap EXIT)

**Complete cleanup function.** Declare all variables up-front as empty strings so the
guards are safe even when an extension is not active. Comments mark which layer each
variable belongs to.

```bash
# ── core ──────────────────────────────────────────────────────────
CONTEXT_TGZ=""
# ── registry ext (tier2-sandbox-registry.md) ──────────────────────
BACKEND_PID=""
SANDBOX_STORAGE=""
SANDBOX_LOG=""
# ── kind ext (tier2-sandbox-kind.md) ──────────────────────────────
KIND_PF_PID=""
KUBECONFIG_TMP=""
KIND_CONFIG_TMP=""

cleanup() {
  # ── core ────────────────────────────────────────────────────────
  [[ -n "$CONTEXT_TGZ" ]]     && rm -f  "$CONTEXT_TGZ"
  rm -f sandbox/__kubectl_local sandbox/__helm_local
  # ── registry ext ────────────────────────────────────────────────
  [[ -n "$BACKEND_PID" ]]     && kill "$BACKEND_PID" 2>/dev/null; wait "$BACKEND_PID" 2>/dev/null || true
  [[ -n "$SANDBOX_STORAGE" ]] && rm -rf "$SANDBOX_STORAGE"
  [[ -n "$SANDBOX_LOG" ]]     && rm -f  "$SANDBOX_LOG"
  # ── kind ext ────────────────────────────────────────────────────
  [[ -n "$KIND_PF_PID" ]]     && kill "$KIND_PF_PID" 2>/dev/null; wait "$KIND_PF_PID" 2>/dev/null || true
  [[ "${KIND_MODE:-false}" == true ]] && kind delete cluster --name "$KIND_CLUSTER_NAME" 2>/dev/null || true
  [[ -n "$KUBECONFIG_TMP" ]]  && rm -f  "$KUBECONFIG_TMP"
  [[ -n "$KIND_CONFIG_TMP" ]] && rm -f  "$KIND_CONFIG_TMP"
}
trap cleanup EXIT
```

> Variables are no-ops when the corresponding extension is not active
> (empty-string guards evaluate false). No conditional logic needed at the call site.

## Key Decisions

| Decision | Rationale |
|----------|-----------|
| **Content-hash image tag** | CLI tgz sha256[:12] as image tag — skip Docker rebuild when source unchanged; any source change → new hash → forced rebuild |
| **Stale image pruning** | Keep only newest 3 images via `docker rmi`; prevents unbounded disk growth across development sessions |
| **Global npm install (not `node src/`)** | Tests the actual installed artifact; catches packaging bugs (missing files in `files[]`) |

## Use Cases

| Scenario | Description |
|----------|-------------|
| Completion debugging | Actually press Tab to verify completion scripts; unit tests can't do this |
| Interactive UX testing | Test prompts, spinners, error messages with a real terminal |
| Local skills exploration | Browse and test `skills.local/` without a remote registry |
| New-hire onboarding | One command to enter a full working environment |

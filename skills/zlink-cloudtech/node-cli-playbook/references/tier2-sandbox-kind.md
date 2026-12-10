# Dev Sandbox — Kind Extension (Helm/K8s)

## Contents

- [When to Use](#when-to-use)
- [Prerequisites](#prerequisites)
- [What This Extension Adds](#what-this-extension-adds)
- [Entry Flags & pnpm Aliases](#entry-flags--pnpm-aliases)
- [Dockerfile Additions (kubectl + helm, kind-mode only)](#dockerfile-additions-kubectl--helm-kind-mode-only)
- [Image Tag Strategy (Two-Mode Split)](#image-tag-strategy-two-mode-split)
- [Air-Gap Binary Injection (`prepare_tool_binaries`)](#air-gap-binary-injection-prepare_tool_binaries)
- [Kind Registry Flow (`run_kind_registry`)](#kind-registry-flow-run_kind_registry)
- [Kind Cluster Config (`kind-config.yaml`)](#kind-cluster-config-kind-configyaml)
- [Registry Mirrors (`certs.d/`)](#registry-mirrors-certsd)
- [Kubeconfig Injection (ADR-014 Pattern)](#kubeconfig-injection-adr-014-pattern)
- [docker run additions (Phase 7)](#docker-run-additions-phase-7)
- [cleanup additions](#cleanup-additions)
- [Key Decisions](#key-decisions)
- [Use Cases](#use-cases)

## When to Use

Apply **on top of** the registry sandbox extension when the project also has a **Helm chart**
and needs to validate the chart against a real Kubernetes cluster locally (deployment,
service wiring, pod lifecycle, `kubectl`/`helm` CLI experience).

## Prerequisites

- [tier2-sandbox.md](tier2-sandbox.md) — Core Docker sandbox is already in place
- [tier2-sandbox-registry.md](tier2-sandbox-registry.md) — Registry extension is already in place
- Project has a Helm chart (e.g. `charts/myapp/`)
- Host PATH includes `kind`, `kubectl`, `helm`

## What This Extension Adds

| Area | Extension |
|------|-----------|
| `sandbox.sh` flags | `--kind`, `--kubectl-url`, `--helm-url` |
| pnpm aliases | `sandbox:kind`, `sandbox:kind:nb` |
| Phase 3 | `prepare_tool_binaries()` — air-gap binary handling + extended image tag |
| Phase 5 | `run_kind_registry()` — kind cluster + Helm deploy + port-forward |
| Phase 7 | Kubeconfig bind-mount into container |
| Dockerfile | `kubectl` + `helm` installed via pinned ARGs + placeholder COPY pattern |
| Entrypoint | PowerShell profile + tool version banner + kind-mode hints |
| Cleanup | Port-forward kill + `kind delete cluster` + kubeconfig tempfile removal |

## Entry Flags & pnpm Aliases

```bash
./sandbox/sandbox.sh --kind                         # kind mode
./sandbox/sandbox.sh --kind --no-build              # kind mode, reuse dist/
./sandbox/sandbox.sh --kubectl-url <url>            # custom kubectl source
./sandbox/sandbox.sh --helm-url <url>               # custom helm source
```

Add to root `package.json`:

```json
{
  "sandbox:kind":    "bash sandbox/sandbox.sh --kind",
  "sandbox:kind:nb": "bash sandbox/sandbox.sh --kind --no-build"
}
```

## Dockerfile Additions (kubectl + helm, kind-mode only)

Add a single `KIND_MODE` ARG that gates the entire tool install block. This avoids
downloading kubectl/helm in default-mode builds, keeping the image lean and the build fast.

```dockerfile
# ── kubectl and helm (kind mode only) ───────────────────────────
# KIND_MODE=true  → install kubectl + helm
# KIND_MODE=false → skip; placeholder files are copied but immediately deleted
ARG KIND_MODE=false
ARG KUBECTL_URL=https://dl.k8s.io/release/v1.31.0/bin/linux/amd64/kubectl
ARG HELM_URL=https://get.helm.sh/helm-v3.17.0-linux-amd64.tar.gz
ARG KUBECTL_SUPPLIED=false
ARG HELM_SUPPLIED=false

# Placeholder files — always present in build context (empty or real binary)
COPY __kubectl_local /tmp/__kubectl_local
COPY __helm_local    /tmp/__helm_local

RUN if [ "$KIND_MODE" = "true" ]; then \
      if [ "$KUBECTL_SUPPLIED" = "true" ]; then \
        install -m 755 /tmp/__kubectl_local /usr/local/bin/kubectl; \
      else \
        curl -sSL "$KUBECTL_URL" -o /usr/local/bin/kubectl && chmod +x /usr/local/bin/kubectl; \
      fi && \
      if [ "$HELM_SUPPLIED" = "true" ]; then \
        install -m 755 /tmp/__helm_local /usr/local/bin/helm; \
      else \
        curl -sSL "$HELM_URL" | tar -xz --strip-components=1 -C /usr/local/bin linux-amd64/helm; \
      fi && \
      kubectl version --client && helm version; \
    fi \
    && rm -f /tmp/__kubectl_local /tmp/__helm_local
```

Keep this block **before** the CLI `npm install` step in the Dockerfile.

> Merging the two tool installs into a single `RUN` step (with the verify inside the
> condition) avoids an extra layer in default-mode images where the block is a no-op.

## Image Tag Strategy (Two-Mode Split)

Default and kind images **never share a tag**, even when built from the same CLI source.
The `-kind-` infix makes the intent immediately visible in `docker images` output:

| Mode | Tag format | Example |
|------|-----------|---------|
| Default | `mytool-sandbox:<TGZ_HASH>` | `mytool-sandbox:a3f9c2e81b04` |
| Kind | `mytool-sandbox:<TGZ_HASH>-kind-k<KUBE_TAG>-h<HELM_TAG>` | `mytool-sandbox:a3f9c2e81b04-kind-kdefault-hdefault` |

This means:
- A default-mode build never evicts a kind-mode image and vice versa
- Both images can coexist; the correct one is selected by `sandbox.sh` based on `KIND_MODE`
- Changing the kubectl/helm source only busts kind-mode tags; default-mode cache is unaffected

```bash
if [[ "$KIND_MODE" == true ]]; then
  KUBE_TAG="default"
  HELM_TAG="default"
  prepare_tool_binaries   # sets KUBE_TAG, HELM_TAG, KUBECTL_SUPPLIED, HELM_SUPPLIED
  IMAGE_TAG="mytool-sandbox:${TGZ_HASH}-kind-k${KUBE_TAG}-h${HELM_TAG}"
else
  # Write empty placeholder files so Dockerfile COPY never fails
  > sandbox/__kubectl_local
  > sandbox/__helm_local
  IMAGE_TAG="mytool-sandbox:${TGZ_HASH}"
fi

# Build args differ by mode
KIND_BUILD_ARGS=()
if [[ "$KIND_MODE" == true ]]; then
  KIND_BUILD_ARGS=(
    --build-arg "KIND_MODE=true"
    --build-arg "KUBECTL_URL=${KUBECTL_URL:-}"
    --build-arg "HELM_URL=${HELM_URL:-}"
    --build-arg "KUBECTL_SUPPLIED=${KUBECTL_SUPPLIED}"
    --build-arg "HELM_SUPPLIED=${HELM_SUPPLIED}"
  )
fi

docker build \
  --build-arg "TGZ_NAME=$TGZ_NAME" \
  "${KIND_BUILD_ARGS[@]}" \
  -f sandbox/Dockerfile -t "$IMAGE_TAG" sandbox/
```

## Air-Gap Binary Injection (`prepare_tool_binaries`)

For air-gapped or corporate-mirror environments, expose `--kubectl-url` / `--helm-url`:

```bash
# Internal HTTP mirror
./sandbox/sandbox.sh --kubectl-url https://mirror.internal/kubectl

# Pre-downloaded binary (file:// — validated before docker build)
./sandbox/sandbox.sh --kubectl-url file:///opt/binaries/kubectl
./sandbox/sandbox.sh --helm-url   file:///opt/binaries/helm
```

### Implementation

```bash
# Called before docker build. Creates sandbox/__kubectl_local and sandbox/__helm_local.
prepare_tool_binaries() {
  local tool url local_path placeholder tag_val

  for tool in kubectl helm; do
    if [[ "$tool" == "kubectl" ]]; then
      url="$KUBECTL_URL"; placeholder="sandbox/__kubectl_local"
    else
      url="$HELM_URL";    placeholder="sandbox/__helm_local"
    fi

    if [[ -z "$url" ]]; then
      > "$placeholder"                       # empty: Dockerfile downloads via default ARG
      tag_val="default"

    elif [[ "$url" == file://* ]]; then
      local_path="${url#file://}"
      if [[ ! -f "$local_path" || ! -r "$local_path" ]]; then
        echo "Error: --${tool}-url file not found: $local_path" >&2; exit 1
      fi
      cp "$local_path" "$placeholder"
      tag_val=$(sha256sum "$local_path" | awk '{print $1}' | head -c 8)
      # Set KUBECTL_SUPPLIED=true / HELM_SUPPLIED=true
      [[ "$tool" == "kubectl" ]] && KUBECTL_SUPPLIED="true" || HELM_SUPPLIED="true"

    elif [[ "$url" == http://* || "$url" == https://* ]]; then
      > "$placeholder"                       # empty: Dockerfile downloads via build-arg URL
      tag_val=$(echo -n "$url" | sha256sum | awk '{print $1}' | head -c 8)

    else
      echo "Error: unsupported scheme in --${tool}-url: $url" >&2
      echo "  Accepted: http://, https://, file://" >&2; exit 1
    fi

    [[ "$tool" == "kubectl" ]] && KUBE_TAG="$tag_val" || HELM_TAG="$tag_val"
  done
}
```

**Key rules**:
- Placeholder files (`__kubectl_local`, `__helm_local`) **must always exist** in the build
  context before `docker build` — even as empty files — so `COPY` never fails
- `file://` path is validated *before* `docker build` starts (fast-fail)
- Both placeholder files are removed in the cleanup EXIT trap

## Kind Registry Flow (`run_kind_registry`)

```bash
run_kind_registry() {
  # 1. Build backend Docker image (used inside kind; not on a registry)
  docker build -f backend/Dockerfile -t "$BACKEND_IMAGE" .

  # 2. Delete any stale cluster left over from a previous session.
  #    This is the safety net for unclean exits (SIGKILL, force-quit terminal)
  #    where the EXIT trap could not run. On a normal exit the trap fires and
  #    deletes the cluster already; this step is a no-op in that case.
  kind get clusters 2>/dev/null | grep -q "^${KIND_CLUSTER_NAME}$" && \
    kind delete cluster --name "$KIND_CLUSTER_NAME"

  # 3. Resolve kind config template (certs.d mount + containerd patches)
  mkdir -p "$REPO_ROOT/sandbox/certs.d"
  KIND_CONFIG_TMP=$(mktemp /tmp/mytool-sandbox-kind-config-XXXXXX.yaml)
  sed "s|__SANDBOX_CERTS_D__|$REPO_ROOT/sandbox/certs.d|g" \
    "$REPO_ROOT/sandbox/kind-config.yaml" > "$KIND_CONFIG_TMP"

  # 4. Create cluster with config + load image (avoids a registry pull)
  kind create cluster --name "$KIND_CLUSTER_NAME" --config "$KIND_CONFIG_TMP" --wait 60s
  kind load docker-image "$BACKEND_IMAGE" --name "$KIND_CLUSTER_NAME"

  # 5. Deploy via Helm
  #    persistence.enabled=false → emptyDir (no PVC required)
  #    image.pullPolicy=Never    → uses the loaded image, not a remote registry
  helm install sr charts/myapp \
    --set "image.repository=myapp-sandbox" \
    --set "image.tag=local" \
    --set "image.pullPolicy=Never" \
    --set "auth.token=${SANDBOX_TOKEN}" \
    --set "persistence.enabled=false" \
    --wait --timeout 90s

  # 6. Port-forward: svc → localhost:SANDBOX_PORT
  kubectl port-forward svc/myapp "${SANDBOX_PORT}:80" > /dev/null 2>&1 &
  KIND_PF_PID=$!

  # 7. Health check (10s, 0.5s interval)
  local ready=false
  for i in $(seq 1 20); do
    curl -sf "http://localhost:${SANDBOX_PORT}/health" > /dev/null 2>&1 && ready=true && break
    sleep 0.5
  done
  [[ "$ready" != true ]] && {
    echo "Error: registry did not become reachable within 10s." >&2
    kubectl logs deployment/myapp --tail=40 >&2 || true
    exit 1
  }

  # 8. Export self-contained kubeconfig (all certs as base64 inline, no file refs)
  KUBECONFIG_TMP=$(mktemp /tmp/mytool-sandbox-kubeconfig-XXXXXX.yaml)
  kind get kubeconfig --name "$KIND_CLUSTER_NAME" > "$KUBECONFIG_TMP"
  # mktemp creates the file with mode 600 — private key material is not world-readable
}
```

## Kind Cluster Config (`kind-config.yaml`)

Instead of hard-coding `kind create cluster` with no config, provide a **committed template**
(`sandbox/kind-config.yaml`) that enables containerd registry mirror support by default.

### Template

```yaml
# kind cluster configuration for sandbox --kind mode.
#
# The __SANDBOX_CERTS_D__ placeholder is resolved at runtime by sandbox.sh
# to the absolute path of sandbox/certs.d/ on the host.
#
# To add worker nodes, duplicate a node entry below and replicate the
# extraMounts block so that certs.d is available on every node.
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
containerdConfigPatches:
  # containerd 1.x (config version 2) — used by current kind images
  - |-
    [plugins."io.containerd.grpc.v1.cri".registry]
      config_path = "/etc/containerd/certs.d"
  # containerd 2.x (config version 3) — future-proof for upcoming kind images
  - |-
    [plugins."io.containerd.cri.v1.images".registry]
      config_path = "/etc/containerd/certs.d"
nodes:
  - role: control-plane
    extraMounts:
      - hostPath: __SANDBOX_CERTS_D__
        containerPath: /etc/containerd/certs.d
        readOnly: true
```

### Runtime Resolution

`sandbox.sh` resolves the `__SANDBOX_CERTS_D__` placeholder via `sed` at runtime
(see step 3 in [`run_kind_registry`](#kind-registry-flow-run_kind_registry) above).
Add `KIND_CONFIG_TMP=""` to global variables and clean it up in the EXIT trap.

### Containerd Version Compatibility

kind images ship different containerd versions. The `config_path` setting lives under
different plugin paths depending on the containerd version:

| Containerd | Config version | Plugin path |
|------------|---------------|-------------|
| 1.x | 2 | `plugins."io.containerd.grpc.v1.cri".registry` |
| 2.x | 3 | `plugins."io.containerd.cri.v1.images".registry` |

**Include both patches** — containerd silently ignores unknown plugin paths, so including
both is safe and future-proof. No runtime detection needed.

### Key Rules

- Placeholder must be `__SANDBOX_CERTS_D__` (resolved via `sed` at runtime)
- `kind-config.yaml` is a committed template — users can edit it to add worker nodes,
  change networking, etc.
- Worker nodes must replicate the `extraMounts` block to receive `certs.d/` content

## Registry Mirrors (`certs.d/`)

The `sandbox/certs.d/` directory is mounted read-only into every kind node at
`/etc/containerd/certs.d/`. This enables private registry mirrors and proxy caches
without any containerd restart.

### Directory Layout

```
sandbox/certs.d/
├── README.md               ← tracked by git (usage guide)
├── docker.io/              ← mirror config for Docker Hub
│   └── hosts.toml
├── ghcr.io/                ← mirror config for GitHub Container Registry
│   └── hosts.toml
├── myregistry.io:5000/     ← private registry (port in dir name)
│   ├── hosts.toml
│   └── ca.crt              ← optional CA cert (referenced from hosts.toml)
└── _default/               ← fallback for ALL registries
    └── hosts.toml
```

### Examples

```toml
# --- docker.io/hosts.toml (Docker Hub mirror) ---
server = "https://registry-1.docker.io"
[host."https://mirror.example.com"]
  capabilities = ["pull", "resolve"]

# --- _default/hosts.toml (global fallback for ALL registries) ---
[host."https://registry.example.com"]
  capabilities = ["pull", "resolve"]

# --- myregistry.io:5000/hosts.toml (private, skip TLS) ---
[host."http://myregistry.io:5000"]
  capabilities = ["pull", "resolve", "push"]
  skip_verify = true
```

Full `hosts.toml` field reference: [containerd registry host configuration](https://github.com/containerd/containerd/blob/main/docs/hosts.md)

### Gitignore Rules

Track only `README.md` inside `certs.d/`; ignore all user-provided mirror configs
(which may contain private registry URLs):

```gitignore
sandbox/certs.d/*
!sandbox/certs.d/README.md
```

### Key Rules

- Updates to `certs.d/` take effect immediately — no containerd restart required
- `_default/hosts.toml` applies to all registries as a global fallback
- Paths inside `hosts.toml` can be absolute or relative to the `hosts.toml` file

## Kubeconfig Injection (ADR-014 Pattern)

After `run_kind_registry()`, prepare the kubeconfig bind-mount before calling `docker run`:

```bash
KUBECONFIG_ENV=()
if [[ "$KIND_MODE" == true && -n "$KUBECONFIG_TMP" ]]; then
  DOCKER_VOLS+=("--volume" "$KUBECONFIG_TMP:/root/.kube/config:ro")
  KUBECONFIG_ENV=("--env" "KUBECONFIG=/root/.kube/config")
fi
```

Then pass `"${KUBECONFIG_ENV[@]}"` to `docker run` (see [docker run additions](#docker-run-additions-phase-7) below).

### Why Bind-Mount, Not Env-Var

| Criterion | Bind-Mount (chosen) | Env-Var (`KUBECONFIG_DATA`) |
|-----------|:-------------------:|:---------------------------:|
| Entrypoint coupling | None — file just exists | Must decode + write to disk |
| Size limits | Unlimited | ARG_MAX risk (~2 MB) |
| Security | mode-600 tmpfile + `:ro` mount | Private key in an env var |
| Cleanup | EXIT trap `rm -f` | N/A |

### Why `--network=host` Matters Here

The kind API server binds to `127.0.0.1:<port>` on the host. With `--network=host` the
container shares the host network namespace — the kubeconfig's `server:` address works
as-is. Bridge networking would require rewriting the server address to the host's bridge IP.

### Self-Contained Kubeconfig

`kind get kubeconfig` embeds all certificate data as base64-inline fields. This is
critical because the container filesystem is separate from the host — file-path
`certificate-authority` / `client-certificate` fields would break inside the container.

## docker run additions (Phase 7)

Append these flags to the registry extension's `docker run` call. Populate
`DOCKER_VOLS` and `KUBECONFIG_ENV` **before** calling `docker run`:

```bash
# Add kubeconfig volume to DOCKER_VOLS (set inside run_kind_registry):
DOCKER_VOLS+=("--volume" "$KUBECONFIG_TMP:/root/.kube/config:ro")

# Env array passed as separate flags:
KUBECONFIG_ENV=("--env" "KUBECONFIG=/root/.kube/config")

# Then in docker run append:
"${KUBECONFIG_ENV[@]}"
--env "SANDBOX_MODE=kind (helm/k8s)"      # overrides the registry ext value
```

> `SANDBOX_MODE` containing `"kind"` triggers the kubectl/helm hints in the entrypoint
> banner. No entrypoint change required.

## cleanup additions

Add these variables and cleanup lines to the complete cleanup block in
[tier2-sandbox.md § Cleanup](tier2-sandbox.md#cleanup-trap-exit):

```bash
# Variables to declare at top of script (alongside core + registry ext variables):
KIND_PF_PID=""
KUBECONFIG_TMP=""
KIND_CONFIG_TMP=""

# Lines to add inside cleanup(), after registry ext items:
[[ -n "$KIND_PF_PID" ]]            && kill "$KIND_PF_PID" 2>/dev/null; wait "$KIND_PF_PID" 2>/dev/null || true
[[ "${KIND_MODE:-false}" == true ]] && kind delete cluster --name "$KIND_CLUSTER_NAME" 2>/dev/null || true
[[ -n "$KUBECONFIG_TMP" ]]         && rm -f "$KUBECONFIG_TMP"
[[ -n "$KIND_CONFIG_TMP" ]]        && rm -f "$KIND_CONFIG_TMP"
```

## Image Pruning for Kind-Mode Images

No extra pruning logic is needed. The image pruning block in
[tier2-sandbox.md § Content-Hash Image Cache](tier2-sandbox.md#content-hash-image-cache)
uses `grep '^mytool-sandbox:'` which matches **both** default-mode tags
(`mytool-sandbox:<hash>`) and kind-mode tags (`mytool-sandbox:<hash>-kind-k…-h…`).
The "keep newest 3" cap therefore applies across all sandbox images regardless of mode.

## Key Decisions

| Decision | Rationale |
|----------|-----------|
| **`KIND_MODE` ARG gates tool install** | Default-mode builds skip kubectl/helm entirely — no download, no extra image size; single Dockerfile serves both modes via one conditional `RUN` |
| **`-kind-` infix in image tag** | Default and kind images never collide in local cache; tool-source changes bust only kind tags; `docker images` output is self-documenting |
| **Empty placeholder stubs in default mode** | `__kubectl_local` / `__helm_local` must exist for `COPY` to succeed even when tools are not installed; default mode writes empty files, kind mode writes real binaries |
| **Bind-mount kubeconfig** | No entrypoint coupling, no size limits, mode-600 file, clean EXIT-trap lifecycle |
| **`--network=host`** | Kind API server on `127.0.0.1` is reachable from container; no address rewriting needed |
| **Self-contained kubeconfig** | `kind get kubeconfig` embeds all certs inline; file-path cert refs would break inside the container |
| **Stale cluster pre-delete** | `kind delete cluster` before `kind create cluster` ensures a clean start after a failed previous run |
| **`persistence.enabled=false`** | `emptyDir` storage in kind — no PVC provisioner needed; test data is ephemeral and recreated via seed |
| **`image.pullPolicy=Never`** | Forces Kubernetes to use the locally-loaded image; prevents pull failures when no registry is configured |
| **Committed `kind-config.yaml` template** | Users can freely edit to add worker nodes or change settings; placeholder-based `sed` resolution avoids extra dependencies (envsubst) |
| **Dual containerd patches (1.x + 2.x)** | containerd silently ignores unknown plugin paths; including both patches is safe and future-proof — no runtime detection needed |
| **`certs.d/` mounted read-only** | containerd hot-reloads `certs.d/` content (no restart); gitignore keeps user mirror configs private |

## Use Cases

| Scenario | Description |
|----------|-------------|
| Helm chart validation | Deploy chart to a real K8s cluster; verify pod readiness and service routing |
| K8s troubleshooting | Run `kubectl logs`, `kubectl describe`, `kubectl exec` against a live pod |
| Ingress / HTTPRoute testing | Validate gateway config with real `kubectl apply` |
| Air-gapped environments | Use `--kubectl-url file://...` + `--helm-url file://...` with pre-downloaded binaries |
| Chart upgrade testing | `helm upgrade sr charts/myapp --set ...` from inside the sandbox shell |
| Private registry mirrors | Place `hosts.toml` in `sandbox/certs.d/<registry>/` to pull images via corporate proxy or mirror |
| China network mirrors | Configure `sandbox/certs.d/docker.io/hosts.toml` with a China-region Docker Hub mirror |

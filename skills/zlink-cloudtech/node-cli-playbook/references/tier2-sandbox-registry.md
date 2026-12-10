# Dev Sandbox — Registry Extension

## Contents

- [When to Use](#when-to-use)
- [Prerequisites](#prerequisites)
- [What This Extension Adds](#what-this-extension-adds)
- [Phase Flow (with registry)](#phase-flow-with-registry)
- [Entry Flags & pnpm Aliases](#entry-flags--pnpm-aliases)
- [Start Registry (Phase 5)](#start-registry-phase-5)
- [Seed Skills (Phase 6)](#seed-skills-phase-6)
- [docker run additions (Phase 7)](#docker-run-additions-phase-7)
- [cleanup additions](#cleanup-additions)
- [Key Decisions](#key-decisions)
- [Use Cases](#use-cases)

## When to Use

Apply **on top of** the core Docker sandbox when the project also has an **Express backend**
acting as a local artifact registry, and you need end-to-end upload/download/list testing
from inside the container.

## Prerequisites

- [tier2-sandbox.md](tier2-sandbox.md) — Core Docker sandbox already in place
- Project has an Express backend package (e.g. `backend/`)

## What This Extension Adds

| Area | Extension |
|------|-----------|
| `sandbox.sh` flags | `--port <n>` for custom registry port |
| Phase 5 | Start local registry (background Node.js process + health check) |
| Phase 6 | `seed_skills()` — upload all non-draft skills from `skills/` |
| Phase 7 | `--network=host` + `MYTOOL_REGISTRY`/`MYTOOL_TOKEN`/`SANDBOX_PORT` env vars |
| Entrypoint banner | Registry URL, token, `mytool list` / `mytool download` hints |
| Cleanup | Kill backend PID + remove temp storage dir + remove log file |

## Phase Flow (with registry)

```
Phase 1–4: (same as core — build, pack, image tag, docker build)
Phase 5: Start local registry (background Node.js process + health check)
Phase 6: seed_skills — upload all non-draft skills from skills/
Phase 7: docker run -it — --network=host + registry env vars
```

## Entry Flags & pnpm Aliases

```bash
./sandbox/sandbox.sh --port 14000   # use a different local registry port
```

## Start Registry (Phase 5)

```bash
SANDBOX_PORT=13000
SANDBOX_TOKEN="sandbox-dev-token"

echo "▶ Starting local registry on port $SANDBOX_PORT..."
SANDBOX_STORAGE=$(mktemp -d /tmp/mytool-sandbox-storage-XXXXXX)
SANDBOX_LOG=$(mktemp /tmp/mytool-sandbox-backend-XXXXXX.log)

PORT="$SANDBOX_PORT" \
  REGISTRY_TOKEN="$SANDBOX_TOKEN" \
  STORAGE_DIR="$SANDBOX_STORAGE" \
  REGISTRY_PUBLIC_READ=true \
  node "$REPO_ROOT/backend/dist/index.js" > "$SANDBOX_LOG" 2>&1 &
BACKEND_PID=$!

# Health check: up to 10s (20 × 0.5s)
READY=false
for i in $(seq 1 20); do
  curl -sf "http://localhost:${SANDBOX_PORT}/skills" > /dev/null 2>&1 && READY=true && break
  sleep 0.5
done

if [[ "$READY" != true ]]; then
  echo "Error: registry did not start within 10s." >&2
  echo "--- Backend log ---" >&2
  cat "$SANDBOX_LOG" >&2
  exit 1
fi
echo "  ✓ Registry ready at http://localhost:${SANDBOX_PORT} (node process)"
```

## Seed Skills (Phase 6)

```bash
seed_skills() {
  local skills_dir="$REPO_ROOT/skills"
  [[ -d "$skills_dir" ]] || return 0

  echo "▶ Seeding publishable skills from skills/..."
  local count=0

  while IFS= read -r manifest; do
    local skilldir
    skilldir=$(dirname "$manifest")

    # Skip draft skills (draft: true in SKILL.md frontmatter)
    if node -e \
      "const fs=require('fs'); const raw=fs.readFileSync(process.argv[1],'utf8'); const match=raw.match(/^---\\n([\\s\\S]*?)\\n---/); if(!match){process.exitCode=1;} else { const yaml=require('js-yaml'); const frontmatter=yaml.load(match[1]) ?? {}; process.exitCode = frontmatter.draft===true ? 0 : 1; }" \
      -- "$manifest" 2>/dev/null; then
      echo "  ↷ Skipping $(basename "$skilldir") (draft)"
      continue
    fi

    MYTOOL_TOKEN="$SANDBOX_TOKEN" \
      MYTOOL_REGISTRY="http://localhost:$SANDBOX_PORT" \
      node "$REPO_ROOT/cli/bin/mytool.js" upload "$skilldir" > /dev/null 2>&1 || true
    count=$((count + 1))
  done < <(find "$skills_dir" -mindepth 3 -maxdepth 3 -name "SKILL.md" | sort)

  echo "  Seeded $count skill(s)."
}
seed_skills
```

## docker run additions (Phase 7)

Append these flags to the core `docker run` call:

```bash
--network=host
--env "MYTOOL_REGISTRY=http://localhost:$SANDBOX_PORT"
--env "MYTOOL_TOKEN=$SANDBOX_TOKEN"
--env "SANDBOX_PORT=$SANDBOX_PORT"
--env "SANDBOX_MODE=$SANDBOX_MODE_LABEL"
```

`--network=host` is required so the container can reach the host-side registry on `127.0.0.1`
without any port-mapping or bridge address rewriting.

> Entrypoint automatically shows `registry`, `token`, and skill-management hints when
> `SANDBOX_PORT` is set. No entrypoint change required.

## cleanup additions

Add these variables and cleanup lines to the complete cleanup block in
[tier2-sandbox.md § Cleanup](tier2-sandbox.md#cleanup-trap-exit):

```bash
# Variables to declare at top of script (alongside core CONTEXT_TGZ):
BACKEND_PID=""
SANDBOX_STORAGE=""
SANDBOX_LOG=""

# Lines to add inside cleanup(), after core items:
[[ -n "$BACKEND_PID" ]]     && kill "$BACKEND_PID" 2>/dev/null; wait "$BACKEND_PID" 2>/dev/null || true
[[ -n "$SANDBOX_STORAGE" ]] && rm -rf "$SANDBOX_STORAGE"
[[ -n "$SANDBOX_LOG" ]]     && rm -f  "$SANDBOX_LOG"
```

## Key Decisions

| Decision | Rationale |
|----------|-----------|
| **Background Node.js registry** | Faster than Docker-in-Docker; no extra container lifecycle to manage |
| **Temp storage + EXIT trap** | Registry data in `mktemp -d`; always cleaned up even on Ctrl-C |
| **`--network=host`** | Container reaches host-side registry on `127.0.0.1` without bridge plumbing |
| **Draft skill filter** | Node one-liner reads `SKILL.md` frontmatter; skips `draft: true` to keep the seed set clean |

## Use Cases

| Scenario | Description |
|----------|-------------|
| Pre-PR manual testing | Verify upload → download → list round trip before merge |
| Local skill validation | Test `mytool download local:name` + `mytool installed` in container |
| Publish workflow testing | Test `mytool upload` auth, conflict rejection, tgz packaging |
| New-hire demo | One command to enter a full environment with pre-seeded skills |

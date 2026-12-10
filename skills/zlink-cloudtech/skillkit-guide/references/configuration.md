# Skillkit Configuration Guide

## Authentication for GitHub Package Registry

The CLI is published to **GitHub Package Registry** under `@zlink-cloudtech`. You must authenticate to install it.

### Step 1 — Generate a GitHub Token

1. Go to [github.com/settings/tokens](https://github.com/settings/tokens) → **Generate new token (classic)**
2. Enable the **`read:packages`** scope
3. Copy the token (starts with `ghp_`)

### Step 2 — Configure npm/pnpm

```bash
# Route @zlink-cloudtech packages through GitHub Package Registry
npm config set @zlink-cloudtech:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <your-ghp-token>
```

For pnpm, add to `~/.npmrc`:
```ini
@zlink-cloudtech:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<your-ghp-token>
```

> [!IMPORTANT]
> Do **not** use `--registry=https://npm.pkg.github.com` on the install command — that routes all packages through GitHub's registry, causing 404 errors for public npm packages.

### Step 3 — Install CLI

```bash
npm install -g @zlink-cloudtech/skillkit@latest
# or
pnpm install -g @zlink-cloudtech/skillkit@latest
```

After installation, `~/.skillkitrc.json` is **automatically created** with default values from the bundled `skillkitrc.default.json` (if the file does not already exist). No manual setup is required to start using the CLI.

---

## CLI Configuration (`~/.skillkitrc.json`)

The CLI stores persistent config at `~/.skillkitrc.json` with `600` permissions (owner-only).

```json
{
  "registry": "https://registry.skills.zlink.dev",
  "checkUpdates": true,
  "updateProtocol": "github-release"
}
```

The file above is created automatically on `npm install`. To add an auth token or override the registry, use `skillkit config`:

### Set via CLI

```bash
skillkit config set-registry https://registry.skills.zlink.dev
skillkit config set-token ghp_xxxxxxxxxxxxx

# Inspect the current configuration
skillkit config show
```

### Environment Variable Overrides

| Variable | Purpose | Overrides |
|----------|---------|-----------|
| `SKILLKIT_REGISTRY` | Registry URL | `~/.skillkitrc.json` registry |
| `SKILLKIT_TOKEN` | Auth token | `~/.skillkitrc.json` token |
| `SKILLKIT_RELEASE_TOKEN` | GitHub Releases API bearer token | `~/.skillkitrc.json` releaseToken |
| `SKILLKIT_NPM_REGISTRY` | Base URL for `npm-registry` update-checker protocol | Plugin default (`https://registry.npmjs.org`) |

**Priority order:** env vars > `~/.skillkitrc.json` > built-in defaults

---

## Automatic Update Check

After each command completes, the CLI checks for a newer version of `@zlink-cloudtech/skillkit` using a pluggable update-checker protocol.

The following fields in `~/.skillkitrc.json` control this behavior:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `checkUpdates` | `boolean` | `true` | When `false`, the update check is skipped entirely |
| `releaseToken` | `string` | `""` | Bearer token for the release API (required if the repo is private) |
| `updateProtocol` | `string` | `"github-release"` | Protocol plugin used to fetch the latest version |

**Protocol plugins:** The built-in protocols shipped with skillkit are:

| Protocol key | Source | Config |
|---|---|---|
| `github-release` | GitHub Releases API | `SKILLKIT_RELEASE_TOKEN` for private repos |
| `npm-registry` | npm-compatible registry (Verdaccio, etc.) | `SKILLKIT_NPM_REGISTRY` base URL; `SKILLKIT_RELEASE_TOKEN` as Bearer token |

Custom protocols can be registered to support other sources (e.g. GitLab, Gitea). See the `zlink-cloudtech/skillkit-update-protocol-guide` skill for development guidance.

```bash
# Disable update check
skillkit config set-update-check false

# Use a custom protocol plugin
skillkit config set-update-protocol my-custom-protocol

# Switch to npm-registry protocol (e.g. local Verdaccio)
export SKILLKIT_NPM_REGISTRY=https://verdaccio.example.com
skillkit config set-update-protocol npm-registry

# Authenticate for a private repo or authenticated Verdaccio
skillkit config set-release-token ghp_xxxxxxxxxxxxx
# or via env var (takes priority):
export SKILLKIT_RELEASE_TOKEN=ghp_xxxxxxxxxxxxx
```

---

## Update Check Diagnostics (`~/.skillkit-update-cache.json`)

The CLI maintains a local cache file at `~/.skillkit-update-cache.json` (mode `600`) to track update-check state across runs. When a plugin fails, the cache includes a `lastFailure` entry with structured diagnostic details to aid troubleshooting.

**Example cache with a failure recorded:**

```json
{
  "failureCount": 2,
  "lastFailureWarnAt": "2026-04-01T10:00:00.000Z",
  "lastFailure": {
    "at": "2026-04-01T10:00:00.000Z",
    "protocol": "github-release",
    "request": "GET https://api.github.com/repos/zlink-cloudtech/agent-skills/releases/latest",
    "reason": "HTTP 403 Forbidden",
    "currentVersion": "1.2.3"
  }
}
```

**Cache fields:**

| Field | Type | Description |
|-------|------|-------------|
| `failureCount` | `number` | Consecutive failures since the last successful check. Reset to `0` on success. |
| `lastFailureWarnAt` | `string` (ISO) | Timestamp of the last time the failure warning was printed to stderr. |
| `lastFailure` | object | Diagnostic snapshot of the most recent plugin failure. **Cleared on the next successful check.** |
| `lastFailure.at` | `string` (ISO) | Timestamp of the failure. |
| `lastFailure.protocol` | `string` | Update-checker protocol key in use (e.g. `"github-release"`). |
| `lastFailure.request` | `string` | Method + URL that was attempted (e.g. `"GET https://..."`). |
| `lastFailure.reason` | `string` | Human-readable failure reason (HTTP status or error message). |
| `lastFailure.currentVersion` | `string` | CLI version at the time of the failure. |

**Troubleshooting with the cache:**

```bash
# Inspect the last failure (pretty-printed)
cat ~/.skillkit-update-cache.json

# Common reasons and fixes:
# "HTTP 403 Forbidden"  → set a release token: skillkit config set-release-token <token>
# "HTTP 404 Not Found"  → wrong protocol or private repo; check updateProtocol setting
# "The operation was aborted." → timeout (3 s); network is slow or blocked
# "ECONNREFUSED"        → registry unreachable; check SKILLKIT_NPM_REGISTRY or network

# Disable the update check entirely to silence all warnings:
skillkit config set-update-check false
```

---

## Backend Registry Environment Variables

For self-hosted registry deployments:

| Variable | Default | Purpose |
|----------|---------|---------|
| `REGISTRY_TOKEN` | — | Auth token for uploads (required) |
| `REGISTRY_PUBLIC_READ` | `true` | `false` = auth required for all endpoints |
| `STORAGE_DIR` | `./storage/skills` | Skill storage directory |
| `PORT` | `3000` | HTTP listen port |

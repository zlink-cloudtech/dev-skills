# Auto-Update System — Plugin Framework + Built-in Protocols

## Contents

- [Architecture](#architecture)
- [Plugin Contract](#plugin-contract)
- [Registry API](#registry-api)
- [Self-Registration Pattern](#self-registration-pattern)
- [Built-in: GitHub Release](#built-in-github-release)
- [Built-in: NPM Registry](#built-in-npm-registry)
- [Protocol Comparison](#protocol-comparison)
- [Notifier: Failure Tolerance + Cooldown](#notifier-failure-tolerance--cooldown)
- [Config Commands](#config-commands)

## Architecture

```
CLI Startup → checkForUpdates()
                  │ reads config.updateProtocol
                  ▼
              Plugin Registry (Map<string, Plugin>)
                  │
           ┌──────┼──────┐
           ▼      ▼      ▼
     github-release  npm-registry  (custom)
```

## Plugin Contract

```typescript
export interface UpdateCheckerContext {
  currentVersion: string;    // pure semver
  releaseToken?: string;     // Bearer token (private repos)
  timeoutMs: number;         // network timeout
}

export interface PluginFetchResult {
  version: string | null;
  failure?: { request?: string; reason: string };
}

export interface UpdateCheckerPlugin {
  readonly name: string;
  fetchLatestVersion(ctx: UpdateCheckerContext): Promise<PluginFetchResult>;
}
```

## Registry API

```typescript
const registry = new Map<string, UpdateCheckerPlugin>();

export function registerUpdateChecker(protocol: string, plugin: UpdateCheckerPlugin): void {
  registry.set(protocol.toLowerCase(), plugin);  // key auto-lowercased
}

export function getUpdateChecker(protocol: string): UpdateCheckerPlugin | undefined {
  return registry.get(protocol.toLowerCase());
}

export function listUpdateCheckerProtocols(): string[] {
  return [...registry.keys()].sort();
}
```

## Self-Registration Pattern

Each plugin self-registers at module load — zero config:

```typescript
// github-release-checker.ts (bottom)
registerUpdateChecker("github-release", githubReleasePlugin);

// npm-registry-checker.ts (bottom)
registerUpdateChecker("npm-registry", npmRegistryPlugin);
```

## Built-in: GitHub Release

```typescript
const githubReleasePlugin: UpdateCheckerPlugin = {
  name: "github-release",
  async fetchLatestVersion(ctx) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
    try {
      const headers: Record<string, string> = { Accept: "application/vnd.github.v3+json" };
      if (ctx.releaseToken) headers.Authorization = `Bearer ${ctx.releaseToken}`;
      const res = await fetch(GITHUB_RELEASES_API, { headers, signal: controller.signal });
      if (!res.ok) return { version: null, failure: { reason: `HTTP ${res.status}` } };
      const data = (await res.json()) as { tag_name?: string };
      return { version: data.tag_name?.replace(/^v/, "") ?? null };
    } catch (err) {
      return { version: null, failure: { reason: String(err) } };
    } finally {
      clearTimeout(timer);
    }
  },
};
```

## Built-in: NPM Registry

```typescript
const npmRegistryPlugin: UpdateCheckerPlugin = {
  name: "npm-registry",
  async fetchLatestVersion(ctx) {
    const base = process.env.MYTOOL_NPM_REGISTRY || "https://registry.npmjs.org";
    const url = `${base}/${encodeURIComponent(NPM_PACKAGE)}`;
    // Same fetch + AbortController pattern ...
    const data = await res.json();
    return { version: data["dist-tags"]?.latest ?? null };
  },
};
```

## Protocol Comparison

| | GitHub Release | NPM Registry |
|-|---------------|--------------|
| Source | GitHub Releases API | npm registry HTTP API |
| Version field | `tag_name` (strip `v` prefix) | `dist-tags.latest` |
| Auth | Bearer token (private repos) | Usually none |
| Custom source | — | `MYTOOL_NPM_REGISTRY` env var |

## Notifier: Failure Tolerance + Cooldown

### Output Format (canonical — do not deviate)

**Update available** (written to `stderr`):
```
                                        ← leading blank line
⚡ Update available!  0.1.0 → 1.2.3
   Run: npm install -g @myorg/mytool
                                        ← trailing blank line
```

Chalk mapping:
| Part | Color |
|------|-------|
| `⚡ Update available!` | `chalk.yellow(...)` |
| current version | `chalk.dim(...)` |
| `→` | plain |
| latest version | `chalk.cyan(...)` |
| install command | `chalk.bold(...)` |

**Update check failed** (written to `stderr`, shown only after ≥ 3 consecutive failures AND ≥ 24 h since last warning):
```
                                        ← leading blank line
⚠  Update check failed (3 consecutive failures).
   [github-release] GET https://... → HTTP 403
   Tip: run mytool config set-update-check false to disable.
                                        ← trailing blank line
```

Diagnostic line format: `[protocol] ${request} → ${reason}` when `request` is present; `Protocol: ${protocol}` as fallback.

> **Always write to `stderr`, never `stdout`.** Update notices must not pollute pipes
> (`mytool list | grep foo` must stay clean).

### Cache Schema (`~/.mytoolrc-update-cache.json`)

```typescript
interface UpdateCache {
  lastFailureWarnAt?: string;  // ISO timestamp — cooldown anchor
  failureCount?: number;       // consecutive failure count
  lastFailure?: {              // diagnostic snapshot of the most recent failure
    at: string;                // ISO timestamp
    protocol: string;          // e.g. "github-release"
    request?: string;          // method + URL, if provided by plugin
    reason: string;            // human-readable reason
    currentVersion: string;    // CLI version at failure time
  };
}
```

Cache writes are non-fatal: wrap in try/catch, never throw.

### Implementation

```typescript
import chalk from "chalk";

const FAILURE_THRESHOLD = 3;
const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 h

export async function checkForUpdates(): Promise<void> {
  try {
    const config = await readConfig();
    if (!config.checkUpdates) return;

    const current = getCurrentVersion();
    const resolvedProtocol = config.updateProtocol || DEFAULT_UPDATE_PROTOCOL;
    const { version: latest, failure } = await fetchLatestVersion(
      config.releaseToken,
      resolvedProtocol,
    );

    if (latest) {
      // Success — reset failure state.
      await writeUpdateCache({ failureCount: 0, lastFailure: undefined });

      if (isNewerVersion(current, latest)) {
        process.stderr.write(
          `\n${chalk.yellow("⚡ Update available!")} ${chalk.dim(current)} → ${chalk.cyan(latest)}\n` +
            `   Run: ${chalk.bold("npm install -g @myorg/mytool")}\n\n`,
        );
      }
    } else {
      // Failure — count up and conditionally warn.
      const cache = await readUpdateCache();
      const newCount = (cache.failureCount ?? 0) + 1;
      const lastWarnAt = cache.lastFailureWarnAt
        ? new Date(cache.lastFailureWarnAt).getTime()
        : 0;
      const cooldownExpired = Date.now() - lastWarnAt > COOLDOWN_MS;

      const failurePatch: Partial<UpdateCache> = {
        failureCount: newCount,
        lastFailure: failure
          ? {
              at: new Date().toISOString(),
              protocol: resolvedProtocol,
              request: failure.request,
              reason: failure.reason,
              currentVersion: current,
            }
          : cache.lastFailure,
      };

      if (newCount >= FAILURE_THRESHOLD && cooldownExpired) {
        const diag = failurePatch.lastFailure;
        const diagLine = diag
          ? `   ${chalk.dim(`[${diag.protocol}]`)} ${diag.request ? `${diag.request} → ` : ""}${diag.reason}\n`
          : `   Protocol: ${resolvedProtocol}\n`;
        process.stderr.write(
          `\n${chalk.yellow("⚠  Update check failed")} ` +
            `(${newCount} consecutive failure${newCount > 1 ? "s" : ""}).\n` +
            diagLine +
            `   Tip: run ${chalk.bold("mytool config set-update-check false")} to disable.\n\n`,
        );
        await writeUpdateCache({ ...failurePatch, lastFailureWarnAt: new Date().toISOString() });
      } else {
        await writeUpdateCache(failurePatch);
      }
    }
  } catch {
    // Never let the update check crash the CLI.
  }
}
```

**`isNewerVersion` helper** (avoids the `semver` package):

```typescript
export function isNewerVersion(current: string, latest: string): boolean {
  const parse = (v: string) => v.replace(/^v/, "").split(".").map(Number);
  const [cMaj, cMin, cPat] = parse(current);
  const [lMaj, lMin, lPat] = parse(latest);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}
```

## Config Commands

| Command | Description |
|---------|-------------|
| `mytool config set-update-check <true\|false>` | Enable/disable auto-update checking |
| `mytool config set-update-protocol <protocol>` | Set which protocol plugin to use |

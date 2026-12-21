# Push Skills Tool

Automated script for discovering and publishing every skill under `skills/` to the configured registry.

## Overview

`scripts/push-skills.js`:

1. **Auto-discovers** skills in `skills/<author>/<skill-name>/` by reading their `SKILL.md`
2. **Parses** the YAML frontmatter (with `js-yaml`) and normalizes the manifest
3. **Skips** directories without a usable manifest — invalid YAML or missing required fields — with a yellow warning instead of crashing
4. **Pre-flights** the run, answering every question that would otherwise fail halfway through the batch: CLI present, token configured, registry reachable and actually a skillkit registry, version not already published, drafts confirmed
5. **Publishes** each remaining skill with the `publish` subcommand (sequentially or in parallel)
6. **Reports** per-skill results and a final summary

`SKILL.md` is the single source of truth: there is no `skill.json` manifest.

## Quick Start

### Prerequisites

- Node.js ≥20.0.0
- npm (run `npm install` once; the script imports the root `js-yaml` devDependency)
- The `skillkit` CLI (`npm install -g @zlink-cloudtech/skillkit`, **>= 1.11** for the `--output-format json`
  used by the version check), unless this repository vendors `cli/dist/`
- A registry token (see [Configuration](#configuration)), unless you pass `--no-auth` for a local registry

### Basic Usage

```bash
# Preview what would be pushed
npm run push-skills:dry-run

# Publish all discovered skills
npm run push-skills

# Publish with 4 concurrent processes
npm run push-skills -- --parallel=4
```

## Pre-flight Checks

Every failure that used to happen once per skill — six identical "no token configured" errors,
six identical `HTTP 409` conflicts — is now detected **before the first upload**. A failing check
prints the reason plus hints and stops the run with exit code `1`.

| Check | Fatal? | Fails when | Fix |
| --- | --- | --- | --- |
| Skillkit CLI | yes | the resolved binary does not exist or is not executable | `npm install -g @zlink-cloudtech/skillkit` |
| Token | yes | no token is configured and `--no-auth` was not passed | `skillkit config set-token <token>` |
| Registry reachable | yes | the HTTP request fails or times out (10s) | start the registry; check `--registry` |
| Registry identity | yes | the URL answers with something other than the skillkit REST API (an HTML app, a redirect, a proxy page) | point `--registry` at the registry |
| Token accepted | yes | the registry answers `401`/`403` | refresh the token |
| Version free | no | `skillkit show <ref> --output-format json` lists the version → the skill is skipped | bump `metadata.version` |
| Draft confirmed | no | the skill is a draft → skipped unless approved | `--include-drafts` (see [Drafts](#drafts)) |

A successful pre-flight prints one line per check:

```text
Pre-flight checks:
  ✓ CLI: skillkit
  ✓ Auth: emp***
  ✓ Registry: http://localhost:4000 (12 skill(s) listed)
  ✓ Already published: 3 skill(s) skipped
  ✓ Drafts: 0 approved, 1 skipped
```

### When the registry URL is wrong

Pointing `--registry` at a web app that is not the registry is the most common cause of a batch
that fails on every skill. The script rejects the URL up front instead:

```text
✗ Pre-flight failed: http://localhost:3000/skills is not the skillkit registry API
  http://localhost:3000/skills answered with text/html; charset=utf-8 instead of JSON
  The page title is "Page not found | Next AI Draw.io", which is not a skillkit registry.
  It redirected to http://localhost:3000/en/skills.
  Point --registry / SKILLKIT_REGISTRY / ~/.skillkitrc.json at the registry URL (for example http://localhost:4000), then re-run.
Aborted before publishing anything.
```

## Skill Manifest

Each skill directory needs a `SKILL.md` whose frontmatter carries the manifest. The canonical
(nested) layout keeps `name`, `description` and `license` at the top level and everything else
under `metadata`:

```yaml
---
name: readme-creator
description: Create comprehensive, professional README.md files for software projects.
license: MIT
metadata:
  organization: zlink-cloudtech
  author: zlink-cloudtech
  version: "1.1.2"
  homepage: https://github.com/zlink-cloudtech/agent-skills
  tags:
    - readme
    - documentation
---
```

The script requires `name`, `version` and `author`. `organization` is optional and, when present,
is used as the published namespace (`<organization>/<name>`); otherwise the `skills/<author>/`
directory name is used.

`version` must be semver and `name` must match `^[a-z0-9_-]+$`; a manifest that violates either is
reported in the `Errors:` block during pre-flight and never reaches the registry.

### Legacy flat manifests

Older skills may still keep metadata fields at the top level. The script reads each field as
`metadata.<field> ?? <field>`, so a nested value wins over the flat one:

```yaml
---
name: legacy-skill
description: A skill with a legacy flat manifest.
license: MIT
author: zlink-cloudtech      # legacy flat — still accepted
version: "1.0.0"             # legacy flat — still accepted
tags:
  - legacy
---
```

New and updated skills should use the nested form; `skillkit publish` prints a deprecation
warning when it detects the flat layout.

## Drafts

A skill with `draft: true` is **not published by default**. It is listed as `(draft)` during
discovery and reported as `skipped (draft)`:

```text
Found 2 skill(s):
  - zlink-cloudtech/readme-creator@1.1.3
  - zlink-cloudtech/node-cli-playbook@0.19.4 (draft)
```

To promote drafts in a batch run:

```bash
# asks once per draft, in a terminal
npm run push-skills -- --include-drafts

# no prompts (CI); every draft is promoted
npm run push-skills -- --include-drafts --yes
```

```text
⚠  zlink-cloudtech/node-cli-playbook@0.19.4 is marked as draft. Publish it as a formal release? (y/N)
```

A confirmed draft is published from a **staged copy** whose `draft` flag is set to `false`; the
workspace `SKILL.md` is never rewritten. Without a terminal to confirm on (a pipe, CI), a draft is
skipped unless `--yes` is passed — it is never published silently.

## Duplicate Versions (HTTP 409)

Registry versions are immutable: uploading a version that already exists fails with
`HTTP 409: Conflict`. Before uploading anything the script runs
`skillkit show <ref> --output-format json` for each skill; when the manifest's version appears in
`data.registry.versions` the skill is skipped instead of uploaded. The check goes through the same
CLI that publishes, so it resolves the registry, token and ref exactly like `skillkit publish`:

```text
Summary: 2 pushed, 0 failed, 3 skipped (already published)
Skipped:
  - zlink-cloudtech/readme-creator@1.1.3: already published — bump metadata.version to publish again
```

If a conflict still happens (another publisher won the race), the same `HTTP 409` response is
classified as `already published` for that skill rather than a failure.

To publish a change, bump `metadata.version` in `SKILL.md` (see the version bump rule in
[AGENTS.md](../AGENTS.md)).

## Options

| Option | Description |
| --- | --- |
| `--dry-run` | Discover and report only; no pre-flight network calls and no publish calls |
| `--parallel=N` | Run at most `N` publishes at a time; default `1` (sequential). An invalid value warns and falls back to `1` |
| `--registry=URL` | Override the registry URL |
| `--token=TOKEN` | Override the registry token |
| `--include-drafts` | Also publish `draft: true` skills, each confirmed on the terminal |
| `--yes`, `-y` | Answer yes to the draft-promotion prompts (for CI with `--include-drafts`) |
| `--no-auth` | Skip the token requirement and pass `--no-auth` to `skillkit publish` (local registries only) |

Every option also accepts a space-separated value (`--parallel 2`, `--registry https://...`).

```bash
npm run push-skills -- --dry-run --parallel=2
npm run push-skills -- --registry=https://your-registry.com --token=ghp_...
npm run push-skills -- --parallel 4
npm run push-skills -- --include-drafts --yes
```

## Commands

### `npm run push-skills`

Publishes all discovered skills sequentially.

```bash
npm run push-skills
```

**Output:**

```text
🚀 Skill Registry Push Tool

Configuration:
  Registry: https://registry.skills.zlink.dev
  Token: ghp***

Discovering skills...
Found 2 skill(s):
  - zlink-cloudtech/mcp-builder@1.1.4
  - zlink-cloudtech/readme-creator@1.1.2

Pre-flight checks:
  ✓ CLI: skillkit
  ✓ Auth: ghp***
  ✓ Registry: https://registry.skills.zlink.dev (2 skill(s) listed)

Pushing with concurrency=1...
→ Pushing zlink-cloudtech/mcp-builder@1.1.4... ✓ Published zlink-cloudtech/mcp-builder@1.1.4 (sha256: abc123...)
→ Pushing zlink-cloudtech/readme-creator@1.1.2... ✓ Published zlink-cloudtech/readme-creator@1.1.2 (sha256: def456...)

Summary: 2 pushed, 0 failed
```

### `npm run push-skills:dry-run`

Discovers skills and prints what would be published, without pre-flight network calls and without
invoking the CLI.

```bash
npm run push-skills:dry-run
```

**Output:**

```text
🚀 Skill Registry Push Tool

Configuration:
  Registry: https://registry.skills.zlink.dev
  Token: (not set)

Discovering skills...
  ⚠ Skipping gitlab/gitlab-ci-skill (SKILL.md missing required field: version, author)
Found 6 skill(s):
  - zlink-cloudtech/mcp-builder@1.1.4
  - zlink-cloudtech/readme-creator@1.1.2
  - zlink-cloudtech/node-cli-playbook@0.19.4 (draft)
  ...

[DRY RUN MODE] Will not actually push any skills

Pushing with concurrency=1...
→ Pushing zlink-cloudtech/mcp-builder@1.1.4... (dry-run, skipped)
→ Pushing zlink-cloudtech/node-cli-playbook@0.19.4... (dry-run, draft skipped)
...

[DRY RUN] Would push 5 skill(s), 1 skipped (draft)
Skipped:
  - zlink-cloudtech/node-cli-playbook@0.19.4: draft — pass --include-drafts to publish as a formal release
```

## Configuration

Values are resolved in this order (first match wins):

1. **CLI flags** — `--registry=`, `--token=`
2. **Environment variables** — `SKILLKIT_REGISTRY`, `SKILLKIT_TOKEN`
3. **`~/.skillkitrc.json`**

```json
{
  "token": "ghp_...",
  "registry": "https://your-registry.com"
}
```

4. **Defaults** — registry `https://registry.skills.zlink.dev`, empty token

The script exports the resolved registry and token as `SKILLKIT_REGISTRY` / `SKILLKIT_TOKEN` to every
child process, so the CLI always publishes where the pre-flight checked.

### Setting Up a Token

```bash
# Option 1: CLI (writes ~/.skillkitrc.json, mode 600)
skillkit config set-token <your-token>

# Option 2: environment variable (current session)
export SKILLKIT_TOKEN=<your-token>
npm run push-skills

# Option 3: edit the config file directly
```

## Skipped Directories

A directory under `skills/` is skipped — with a yellow `⚠ Skipping <author>/<name> (...)` warning
printed to stdout and without aborting the run — when:

| Condition | Message |
| --- | --- |
| No `SKILL.md` | `no SKILL.md found` |
| Unparseable/absent frontmatter | `invalid SKILL.md frontmatter` |
| File cannot be read | `cannot read SKILL.md` |
| Missing required fields | `SKILL.md missing required field: version, author` |

This is how untracked vendor copies such as `skills/gitlab/gitlab-ci-skill/` (frontmatter without
`version`/`author`) are tolerated: they are reported and ignored, and the remaining skills are
still published.

## How It Works

### Discovery Phase

```text
Scan skills/ (one level for authors, one level for skill names)
  ↓
Read skills/<author>/<name>/SKILL.md
  ↓
Parse YAML frontmatter, normalize nested/legacy fields
  ↓
Validate name + version + author, warn and skip on failure
  ↓
Report discovered skills (drafts marked)
```

### CLI Resolution

```text
cli/dist/index.js present (vendored monorepo)?
  ↓ yes → node cli/dist/index.js
  ↓ no  → node_modules/.bin/skillkit present?
  ↓         ↓ yes → run that binary
  ↓         ↓ no  → skillkit on PATH (install with npm i -g @zlink-cloudtech/skillkit)
```

If the repository vendors the CLI (`cli/package.json` present) and `cli/dist/` is missing, the
script builds it first with `pnpm --filter=@zlink-cloudtech/skillkit build`.

### Pre-flight Phase

```text
CLI runnable?            no → abort (1)
Token configured?        no → abort (1), unless --no-auth
GET <registry>/skills    error/401/403/non-JSON → abort (1)
skillkit show <ref> --output-format json per skill
  skill not found (HTTP 404) → new skill, keep it
  version already in data.registry.versions → skip the skill
name/version valid?       no → record the error, skip the skill
draft: true?              no --include-drafts → skip
                          no terminal and no --yes → skip
                          otherwise confirm, publish a staged copy with draft: false
```

### Publish Phase

```text
For each remaining skill (at most --parallel at a time):
  Run: <resolved skillkit> publish <skill-path> [--no-auth]
  with SKILLKIT_REGISTRY / SKILLKIT_TOKEN in the environment
  stdin is closed: every prompt was answered before the batch started
  Track success / failure / HTTP 409
```

### Report Phase

```text
Summarize: pushed count, failed count, skipped (already published), skipped (draft), error details
```

Both the sequential and `--parallel` paths print the same summary.

### Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | The run completed. Individual publish failures are listed in the summary |
| `1` | Fatal: a pre-flight check failed (nothing was uploaded), the CLI build failed, or an unexpected error occurred |

## Use Cases

### First-Time Push

```bash
npm run push-skills:dry-run   # review discovered skills and skips
npm run push-skills           # publish
```

### Faster Multi-Skill Push

```bash
npm run push-skills -- --parallel=4
```

### Promoting a Draft

```bash
npm run push-skills -- --include-drafts
# answer y at the prompt, or run non-interactively:
npm run push-skills -- --include-drafts --yes
```

### Adding a New Skill

```bash
# 1. Create the skill directory
mkdir -p skills/my-org/my-skill

# 2. Add SKILL.md with canonical frontmatter
cat > skills/my-org/my-skill/SKILL.md << 'EOF'
---
name: my-skill
description: My new skill.
license: MIT
metadata:
  organization: my-org
  author: my-org
  version: "1.0.0"
  homepage: https://github.com/my-org/agent-skills
---
EOF

# 3. Add skill assets, then verify discovery
npm run push-skills:dry-run

# 4. Publish
npm run push-skills
```

### CI/CD Integration

```bash
#!/bin/bash
set -e

export SKILLKIT_TOKEN=${{ secrets.REGISTRY_TOKEN }}
export SKILLKIT_REGISTRY=${{ secrets.REGISTRY_URL }}

npm run push-skills -- --parallel=2
```

A pre-flight failure (missing token, wrong registry) fails the step immediately with exit code `1`,
before a single package is uploaded.

## Troubleshooting

### "Pre-flight failed: No registry token configured"

The token is missing from the flags, `SKILLKIT_TOKEN` and `~/.skillkitrc.json`.

```bash
skillkit config set-token <your-token>
# or
export SKILLKIT_TOKEN=<your-token>
```

### "Pre-flight failed: ... is not the skillkit registry API"

The URL answers, but not with the registry API — usually another local web app occupying the port.
The hint names the content type, the page title and any redirect. Check where the registry actually
listens and point the configuration at it:

```bash
curl -s https://registry.skills.zlink.dev/skills | head -c 200
cat ~/.skillkitrc.json
```

### "Pre-flight failed: Registry unreachable at ..."

Nothing is listening, the host is wrong, or the request timed out after 10 seconds. Start the
registry or fix `--registry` / `SKILLKIT_REGISTRY`.

### A version is skipped as "already published"

Registry versions are immutable. Bump `metadata.version` in the skill's `SKILL.md` and re-run — the
version bump rule is in [AGENTS.md](../AGENTS.md).

### "No skills found to push"

**Causes:** no `skills/<author>/<name>/` directories, or every directory was skipped.

**Solution:** run the dry-run and read the warning lines:

```bash
npm run push-skills:dry-run
ls -la skills/my-org/my-skill/
```

### A skill is skipped unexpectedly

Check that `SKILL.md` starts with `---`, closes the frontmatter with `---`, and declares `name`,
`version` and `author` (`metadata.*`, or flat for legacy manifests). The warning names every
missing field.

### A draft was not published

Drafts are skipped unless `--include-drafts` is passed, and the promotion still needs a `y` answer
(or `--yes` when there is no terminal). See [Drafts](#drafts).

### Network / registry connection issues

```bash
curl -v https://registry.skills.zlink.dev/skills
cat ~/.skillkitrc.json
```

## Files

| File | Purpose |
| --- | --- |
| `scripts/push-skills.js` | Main script (Node.js ESM, reads `SKILL.md` with `js-yaml`) |
| `tests/push-skills.test.ts` | Vitest suite driving the script against a stand-in registry and CLI |

## Related Commands

```bash
# Publish a single skill
skillkit publish skills/author/skill-name

# List published skills
skillkit list

# Show skill versions and metadata
skillkit show author/skill-name

# Configure registry settings
skillkit config set-token <token>
```

## See Also

- [CLI source](../../cli/) — `skillkit publish` and the shared frontmatter parser
- [Registry backend](../../backend/) — server API reference
- [AGENTS.md](../AGENTS.md) — SKILL.md frontmatter conventions

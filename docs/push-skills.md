# Push Skills Tool

Automated script for discovering and publishing every skill under `skills/` to the configured registry.

## Overview

`scripts/push-skills.js`:

1. **Auto-discovers** skills in `skills/<author>/<skill-name>/` by reading their `SKILL.md`
2. **Parses** the YAML frontmatter (with `js-yaml`) and normalizes the manifest
3. **Skips** directories without a usable manifest — invalid YAML or missing required fields — with a yellow warning instead of crashing
4. **Resolves** the `skillkit` CLI: a vendored `cli/dist/index.js`, then `node_modules/.bin/skillkit`, then `skillkit` on `PATH`
5. **Publishes** each skill with the `publish` subcommand (sequentially or in parallel)
6. **Reports** per-skill results and a final summary

`SKILL.md` is the single source of truth: there is no `skill.json` manifest.

## Quick Start

### Prerequisites

- Node.js ≥20.0.0
- npm (run `npm install` once; the script imports the root `js-yaml` devDependency)
- The `skillkit` CLI (`npm install -g @zlink-cloudtech/skillkit`), unless this repository vendors `cli/dist/`
- A registry token (see [Configuration](#configuration))

### Basic Usage

```bash
# Preview what would be pushed
npm run push-skills:dry-run

# Publish all discovered skills
npm run push-skills

# Publish with 4 concurrent processes
npm run push-skills -- --parallel=4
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

Pushing with concurrency=1...
→ Pushing zlink-cloudtech/mcp-builder@1.1.4... ✓ Published zlink-cloudtech/mcp-builder@1.1.4 (sha256: abc123...)
→ Pushing zlink-cloudtech/readme-creator@1.1.2... ✓ Published zlink-cloudtech/readme-creator@1.1.2 (sha256: def456...)

Summary: 2 pushed, 0 failed
```

### `npm run push-skills:dry-run`

Discovers skills and prints what would be published, without invoking the CLI.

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
  ...

[DRY RUN MODE] Will not actually push any skills

Pushing with concurrency=1...
→ Pushing zlink-cloudtech/mcp-builder@1.1.4... (dry-run, skipped)

[DRY RUN] Would push 6 skill(s)
```

## Options

| Option | Description |
|--------|-------------|
| `--dry-run` | Discover and report only; no publish calls are made |
| `--parallel=N` | Run at most `N` publishes at a time; default `1` (sequential). An invalid value warns and falls back to `1` |
| `--registry=URL` | Override the registry URL |
| `--token=TOKEN` | Override the registry token |

Every option also accepts a space-separated value (`--parallel 2`, `--registry https://...`).

```bash
npm run push-skills -- --dry-run --parallel=2
npm run push-skills -- --registry=https://your-registry.com --token=ghp_...
npm run push-skills -- --parallel 4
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
|-----------|---------|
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
Report discovered skills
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

### Publish Phase

```text
For each skill (at most --parallel at a time):
  Run: <resolved skillkit> publish <skill-path>
  with SKILLKIT_REGISTRY / SKILLKIT_TOKEN in the environment
  Track success/failure
```

### Report Phase

```text
Summarize: pushed count, failed count, error details
```

Both the sequential and `--parallel` paths print the same summary. The script exits `0` on a
completed run (even with individual failures, which are listed in the summary) and `1` only for
fatal errors such as a failed CLI build.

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

## Troubleshooting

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

### "no token configured" / publish auth error

```bash
skillkit config set-token <your-token>
# or
export SKILLKIT_TOKEN=<your-token>
```

### Network / registry connection issues

```bash
curl -v https://registry.skills.zlink.dev/skills
cat ~/.skillkitrc.json
```

## Files

| File | Purpose |
|------|---------|
| `scripts/push-skills.js` | Main script (Node.js ESM, reads `SKILL.md` with `js-yaml`) |
| `scripts/README.md` | Quick reference guide |
| `scripts/PUSH_SKILLS.md` | Legacy long-form notes |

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
- [AGENTS.md](../../AGENTS.md) — SKILL.md frontmatter conventions

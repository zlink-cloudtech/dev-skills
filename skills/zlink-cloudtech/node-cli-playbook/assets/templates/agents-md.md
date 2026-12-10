# {{AGENT_FILE_NAME}} — {{NAME}}

Technical reference for AI agents working on this repository.

---

## Project Overview

| Package | Name | Description |
|---------|------|-------------|
| `cli/` | `{{SCOPE}}/{{NAME}}` | CLI tool |

---

## Technology Stack

| Category | Choice | Version |
|----------|--------|---------|
| Language | TypeScript | 5.x |
| Runtime | Node.js | ≥20.0.0 |
| Package manager | pnpm | ≥9.0.0 (workspace mode) |
| CLI framework | Commander.js | ^12 |
| Interactive prompts | @inquirer/prompts | ^7.5 |
| Terminal color | chalk | ^5 (ESM) |
| Test framework | Vitest | ^1.6 |

---

## Repository Structure

```
{{NAME}}/
├── VERSION               # Single source of truth for version
├── tsconfig.base.json    # Shared TS config (ES2022, NodeNext, strict)
├── eslint.config.mjs     # ESLint flat config
├── pnpm-workspace.yaml   # Workspace definition
├── package.json          # Root scripts (build, test, lint)
├── scripts/              # version-bump.sh, version-sync.sh, check-versions.sh, pre-commit.sh
<!-- DOCS_TREE_START -->
├── docs/
│   ├── quickstart.md             # Install + 5-min walkthrough
│   ├── configuration.md          # Env vars, config file, priority
│   └── dev.md                    # Build, test, contribute
<!-- DOCS_TREE_END -->
├── cli/
│   ├── bin/{{BIN_NAME}}.js       # Shebang + dynamic import
│   ├── scripts/postinstall.js
│   ├── {{RC_NAME}}rc.default.json
│   └── src/
│       ├── index.ts              # Commander root + command registration
│       ├── commands/             # One file per subcommand
│       ├── lib/                  # Shared utils (no Commander deps)
│       └── types/                # Type definitions + parsers
└── tests/
    ├── vitest.config.ts
    ├── helpers/
    └── integration/
```

---

## Key Conventions

### Config Priority

```
{{ENV_PREFIX}}_TOKEN   env var  >  ~/.{{RC_NAME}}rc.json token  >  ""
```

`~/.{{RC_NAME}}rc.json` is written with mode `600`.

### Error Handling

- Use `process.exitCode = 1` + return — never `process.exit()`
- Catch `ExitPromptError` from `@inquirer/prompts` → exit code 0 (Ctrl+C is not an error)
- Batch operations: collect results, print summary, set exitCode if any failed

---

## CLI Commands

| Command | Description |
|---------|-------------|
| `{{BIN_NAME}} config set-token <tok>` | Persist API token to `~/.{{RC_NAME}}rc.json` |
| `{{BIN_NAME}} config show` | Show config file location and content |

---

## Sync Rules

> **IMPORTANT — Lint sync rule:** `scripts/pre-commit.sh` runs **all** lint scripts
> defined in the root `package.json`. Whenever a lint script is **added or removed**
> from `package.json` (i.e. any script matching the `lint:*` pattern), the
> `pre-commit.sh` file **must be updated in the same commit** to add or remove the
> corresponding step.
>
> | `package.json` script | `pre-commit.sh` step |
> |-----------------------|----------------------|
> | `pnpm lint` | TypeScript type-check (`tsc --noEmit`) |
> | `pnpm lint:eslint` | ESLint code quality check |
> | `pnpm lint:prettier` | Prettier format check |
> | `pnpm lint:md` | Markdown lint |

<!-- COMPLETION_SYNC_RULE_START -->
> **IMPORTANT — Shell completion sync rule:** `cli/src/commands/completion.ts` contains
> the embedded bash, zsh, and fish completion scripts. Whenever a CLI command or option
> is **added, removed, or renamed**, the completion scripts **must be updated in the
> same commit**:
>
> | Change | What to update in `completion.ts` |
> |--------|-----------------------------------|
> | New subcommand added | Add to `commands` variable (bash), `_describe` list (zsh), `complete … -a <cmd>` lines (fish) |
> | New option on a subcommand | Add to the `case` block for that subcommand (bash), `_arguments` list (zsh), `complete … -l <opt>` lines (fish); if the option takes a value, also handle `prev` matching (bash) |
> | Option removed or renamed | Remove/rename in all three shell blocks and update `_filter_used_options` (bash) / `__fish_option_seen` guards (fish) |
> | Subcommand removed | Remove its `case` entry (bash), `args` block (zsh), and all related fish `complete` lines |
>
> Always update the corresponding test in `tests/integration/completion.test.ts`
> to assert the new flag/command is present in all affected shell scripts.
<!-- COMPLETION_SYNC_RULE_END -->

<!-- DOCS_SYNC_RULE_START -->
> **IMPORTANT — Docs sync rule:** `docs/` contains user-facing and developer-facing
> documentation. Whenever a CLI command, config field, environment variable, or API route
> is **added, removed, or renamed**, the corresponding documentation **must be updated in
> the same commit**:
>
> | Change | What to update in `docs/` |
> |--------|---------------------------|
> | New/changed CLI command or option | `quickstart.md` (if basic usage affected), `dev.md` (if dev workflow affected) |
> | New/changed env var or config field | `configuration.md` |
> | New/changed API route | `api-reference.md` |
> | New/changed CI workflow | `ci-cd.md` (if present) |
<!-- DOCS_SYNC_RULE_END -->

---

## Integration Tests

| File | Coverage |
|------|----------|
| `tests/integration/*.test.ts` | (fill in per user story) |

---

## CI/CD & Deployment

| Artifact | Description |
|----------|-------------|
| `.github/workflows/ci.yml` | lint + test on every push to `main` and every PR targeting `main` |
| `.github/workflows/release.yml` | auto-version bump (`patch`) when CI passes on a `main` push |
| `.github/workflows/publish.yml` | publish CLI to NPM + create GitHub Release on semver tag push |

### Git Hooks (local, optional)

Install with `pnpm setup-hooks`.

| Hook | Checks | Speed |
|------|--------|-------|
| `pre-commit` | tsc + eslint + prettier + markdown + check-versions | ~10s |

---

## Environment Variables

| Variable | Package | Default | Description |
|----------|---------|---------|-------------|
| `{{ENV_PREFIX}}_TOKEN` | cli | — | API auth token; overrides `~/.{{RC_NAME}}rc.json` |

---

## Common Commands

```bash
# Install all workspace dependencies
pnpm install

# Build all packages
pnpm build

# Run integration tests
pnpm test

# Type-check without emitting
pnpm lint

# Run CLI from source
cd cli && npx tsx src/index.ts <command>
```

---

## Document Sync

<!-- AGENTS_MD_COMMIT: initial -->

This document was initialized at project scaffold time.

To update this document after code changes, run:

```bash
# Review what changed since the last sync point
git --no-pager log --oneline <AGENTS_MD_COMMIT>..HEAD

# After updating {{AGENT_FILE_NAME}}, record the new HEAD commit:
# Edit the AGENTS_MD_COMMIT marker above with the new commit SHA.
```

When contributing significant changes (new commands, env vars, structural changes),
update the relevant sections in this file and bump the `AGENTS_MD_COMMIT` marker.

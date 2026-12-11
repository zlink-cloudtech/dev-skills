---
name: node-cli-playbook
description: "Playbook for building production-grade Node.js CLI tools with TypeScript (ESM + Commander.js + Vitest). Use when (1) scaffolding a new CLI project from scratch, (2) adding interactive prompts, error handling, or config persistence to an existing CLI, (3) setting up monorepo structure with CI/CD and version management, (4) implementing shell completion, auto-updates, or a private registry backend, or (5) running a guided init to scaffold a verified, zero-failure project skeleton from a natural-language description. Provides progressive 4-tier adoption — start with Tier 1 foundations and add tiers as the project grows. NOT for: Python/Go/Rust CLI tools, Deno or Bun runtimes, or non-Commander CLI frameworks (yargs, oclif, meow)."
license: Complete terms in LICENSE.txt
metadata:
  organization: zlink-cloudtech
  author: zlink-cloudtech
  version: "0.19.3"
  homepage: https://github.com/zlink-cloudtech/agent-skills
  tags:
    - cli
    - nodejs
    - typescript
    - esm
    - commander
    - blueprint
    - monorepo
  draft: true
---

# Node CLI Playbook

Proven patterns for building Node.js CLI tools. Adopt only what you need.

> **Context Budget:** Load reference files **only** for the current task — at most 1–2 reference files per turn. Do not pre-load all references proactively.

## Tier Map

| Tier | When | Modules | References |
|------|------|---------|------------|
| **1 — Foundation** | Every CLI | ESM, Commander, Interactive UX, Errors, Config, Tests | `references/tier1-*.md` |
| **2 — Engineering** | Team / Monorepo | Monorepo, Code quality, Version sync, CI/CD, Sandbox, Docs | `references/tier2-*.md` |
| **3 — Optional** | As needed | Auto-update, Shell completion, Private registry, Brand | `references/tier3-*.md` |
| **4 — AI Collab** | Agent-driven dev | AGENTS.md specification | [references/tier4-agents-md.md](references/tier4-agents-md.md) |

## Module Adoption Triggers

Use this table to decide which reference files to load **before** reading full details.
Match the project's current characteristics against the trigger column.

| Project Characteristic | Module | Reference |
|------------------------|--------|-----------|
| Team project, needs user/dev docs beyond README | Documentation | [tier2-docs.md](references/tier2-docs.md) |
| CLI project needs isolated E2E test env (completion, global install) | Docker Sandbox (core) | [tier2-sandbox.md](references/tier2-sandbox.md) |
| Above + has Express backend, needs upload/download/list e2e testing | Registry Sandbox extension | [tier2-sandbox-registry.md](references/tier2-sandbox-registry.md) |
| Above + has Helm chart (`charts/`), needs K8s validation | Kind Sandbox extension | [tier2-sandbox-kind.md](references/tier2-sandbox-kind.md) |
| CLI is distributed publicly, needs silent upgrade check | Auto-update | [tier3-auto-update.md](references/tier3-auto-update.md) |
| CLI has many subcommands, users want shell Tab-completion (incl. Windows postinstall auto-registration) | Shell completion | [tier3-completion.md](references/tier3-completion.md) |
| CLI needs a private artifact registry backend | Private registry | [tier3-registry.md](references/tier3-registry.md) |
| Product needs white-labeling or multi-brand support | Brand system | [tier3-brand.md](references/tier3-brand.md) |

## Quick Start — Scaffold a New Project

Run the scaffold script to generate a project skeleton:

```bash
bash scripts/scaffold.sh \
  --name my-tool \
  --scope @myorg \
  --output ./my-tool \
  --with-backend \
  --with-tests
```

Optional flags:

| Flag | Default | Description |
|------|---------|-------------|
| `--agent <agent>` | `copilot` | Target AI agent: `copilot`/`roo` → `AGENTS.md`, `claude` → `CLAUDE.md` |
| `--with-completion` | off | Inject shell completion sync rule into the agent instruction file |
| `--with-backend` | off | Include Express backend package + full registry config |
| `--with-tests` | off | Include Vitest tests package |
| `--no-docs` | off | Skip `docs/` directory generation |

Generated structure:

```
my-tool/
├── VERSION               # Single source of truth for version
├── AGENTS.md             # AI agent instruction file (CLAUDE.md for --agent claude)
├── tsconfig.base.json    # Shared TS config (ES2022, NodeNext, strict)
├── eslint.config.mjs     # ESLint flat config
├── pnpm-workspace.yaml   # Workspace definition
├── package.json          # Root scripts (build, test, lint, clean)
├── scripts/              # version-bump.sh, version-sync.sh, check-versions.sh, pre-commit.sh
├── cli/
│   ├── bin/my-tool.js    # Shebang + dynamic import
│   ├── scripts/postinstall.js
│   ├── mytoolrc.default.json
│   └── src/
│       ├── index.ts      # Commander root + command registration
│       ├── commands/     # One file per subcommand
│       ├── lib/          # Shared utils (no Commander deps)
│       └── types/        # Type definitions + parsers
├── docs/                 # (unless --no-docs)
│   ├── quickstart.md     # Install + 5-min walkthrough
│   ├── configuration.md  # Env vars, config file, priority
│   ├── dev.md            # Build, test, contribute
│   └── api-reference.md  # (if --with-backend)
├── backend/              # (if --with-backend)
│   ├── Dockerfile
│   └── src/
│       ├── index.ts      # HTTP bootstrap + SIGTERM
│       ├── app.ts        # Express factory
│       └── ...
└── tests/                # (if --with-tests)
    ├── vitest.config.ts
    ├── helpers/
    └── integration/
```

After scaffolding: `cd my-tool && pnpm install && pnpm build && pnpm test`

## Guided Init Protocol

Activate when the user says "initialize", "scaffold", "set up", "create a new CLI project", provides a project description and requests project creation, or uses a trigger phrase such as "帮我初始化" or "搭建骨架".

Read **[references/guided-init.md](references/guided-init.md)** for the full six-phase protocol (A–F):

| Phase | Purpose |
|-------|---------|
| A — Requirements Interview | Parse signals; two-batch questionnaire (identity + module selection) |
| B — Confirmation | Dry-run summary; wait for user approval |
| C — Scaffold Execution | Run `scaffold.sh` with confirmed flags; verify output |
| D — Post-Scaffold Enhancements | Subcommand stubs (D1), Docker sandbox (D2), Kind extension (D3) |
| E — Full Verification | Run all lint/build/test steps; fix until every applicable step exits 0 |
| F — Summary | Report created packages, stubs, enabled modules, and next steps |

> **Do not skip Phase E.** Every applicable verification step must pass before reporting complete.

---

## Tier 1 — Foundation

### 1. ESM + TypeScript

**Key rules** — see [references/tier1-esm.md](references/tier1-esm.md) for full details:

- `"type": "module"` in all package.json
- Imports MUST use `.js` extension: `import { foo } from "./lib/bar.js"`
- No `__dirname` — use `import.meta.url` + `fileURLToPath()`
- bin entry: `#!/usr/bin/env node` + `import("../dist/index.js")`
- postinstall scripts remain CJS (`require()`)

### 2. Commander.js Patterns

One file per subcommand with `register<Cmd>(program)` pattern.
See [references/tier1-commander.md](references/tier1-commander.md) for entry point setup, nested commands, ref parsing, and local ref prefix.

### 3. Interactive UX

Use `@inquirer/prompts` (select, checkbox, confirm) + `figlet` for ASCII headers + `chalk` for colors.
For multi-step wizards use explicit state machines.
See [references/tier1-interactive.md](references/tier1-interactive.md) for prompt examples, header rendering, and state machine pattern.

### 4. Error Handling

**Core rules** — see [references/tier1-errors.md](references/tier1-errors.md):

- **Never** call `process.exit()` — set `process.exitCode = 1` and return
- Catch `ExitPromptError` (from @inquirer/prompts) → silent exit code 0
- Batch operations: collect successes/failures, print summary, set exitCode if any failed
- Parallel download + serial metadata write (two-phase) for concurrent batch operations
- Backend graceful shutdown: `process.on("SIGTERM", () => server.close(...))`

### 5. Config Persistence

Priority: **env vars > `~/.mytoolrc.json` > defaults**. File mode always `0o600`.

**Critical — call `readConfig()` early in `index.ts`** (before `parseAsync`), not only inside
command actions. The `env` field in the rc file injects env vars into `process.env` as a side
effect of `readConfig()`. If `readConfig()` is never called before `parseAsync`, those env vars
are never injected and config-file `env` has no effect on program behavior.

See [references/tier1-config.md](references/tier1-config.md) for full implementation, type definitions, postinstall bootstrap, and config subcommand patterns.
Base config template: `assets/templates/cli-config-file.ts`. Registry extension: `assets/templates/cli-config-registry.ts`.

### 6. Testing (Vitest)

One test file per user story. Use `useTempDir()` for auto-cleaned temp dirs and `vi.spyOn(process.stdout, "write")` for output capture.
See [references/tier1-testing.md](references/tier1-testing.md) for vitest config, useTempDir, startMockServer, and stdout capture patterns.

## Tier 2 — Engineering

Adopt when the project grows to a team/monorepo context.

| Module | Reference |
|--------|-----------|
| Monorepo (pnpm workspace, package roles, root scripts) | [references/tier2-monorepo.md](references/tier2-monorepo.md) |
| Code quality (ESLint flat + Prettier + markdownlint + hooks) | [references/tier2-quality.md](references/tier2-quality.md) |
| Version management (VERSION → bump/sync/check) | [references/tier2-versioning.md](references/tier2-versioning.md) |
| CI/CD (CI → Release → Publish, GH_PAT for tag triggers) | [references/tier2-cicd.md](references/tier2-cicd.md) |
| Documentation (standard doc set, naming, format templates) | [references/tier2-docs.md](references/tier2-docs.md) |
| Dev sandbox — Docker core (E2E container, content-hash cache, seed data) | [references/tier2-sandbox.md](references/tier2-sandbox.md) |
| Dev sandbox — Kind extension (Helm/K8s, kubeconfig injection, air-gap binaries) | [references/tier2-sandbox-kind.md](references/tier2-sandbox-kind.md) |

## Tier 3 — Optional Modules

Enable only when the specific capability is needed.

| Module | Reference |
|--------|-----------|
| Auto-update (plugin registry, github-release + npm-registry) | [references/tier3-auto-update.md](references/tier3-auto-update.md) |
| Shell completion (embedded bash/zsh/fish/powershell scripts) | [references/tier3-completion.md](references/tier3-completion.md) |
| Private registry (Express + multer, auth, file storage) | [references/tier3-registry.md](references/tier3-registry.md) |
| Brand system (profile-based find-replace + symlinks) | [references/tier3-brand.md](references/tier3-brand.md) |

## Tier 4 — Agent Instruction File

The scaffold generates `AGENTS.md` (or `CLAUDE.md` when `--agent claude` is used) automatically.
For document structure, agent file naming, and auto-generation strategy, see
[references/tier4-agents-md.md](references/tier4-agents-md.md).

### Sync Rules

A **sync rule** tells an AI agent: "when you change X, also update Y in the same commit." Sync rules prevent documentation drift.

For canonical format, built-in lint and shell-completion rules, and the custom-rule catalog, see **[references/sync-rules.md](references/sync-rules.md)**.

## Dependency Quick Reference

### CLI Runtime

| Package | Version | Purpose |
|---------|---------|---------|
| commander | ^12 | CLI framework |
| @inquirer/prompts | ^7.5 | Interactive prompts (ESM) |
| chalk | ^5.3 | Terminal colors (ESM-only) |
| figlet | ^1.7 | ASCII art headers |
| js-yaml | ^4.1 | YAML parsing |
| tar | ^7.4 | Tarball pack/unpack |

### Backend Runtime

| Package | Version | Purpose |
|---------|---------|---------|
| express | ^4.19 | HTTP framework |
| multer | ^1.4.5-lts | File upload (10 MB limit) |
| semver | ^7.6 | Version sorting |
| dotenv | ^17 | Env loading |

### Dev Dependencies

| Package | Purpose |
|---------|---------|
| typescript ^5.4 | Type system |
| vitest ^1.6 | Test framework |
| eslint ^9 (flat config) | Code quality |
| prettier ^3 | Formatting |
| markdownlint-cli2 | Markdown lint |
| tsx ^4 | TypeScript direct execution |

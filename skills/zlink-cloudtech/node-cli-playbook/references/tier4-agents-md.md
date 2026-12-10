# AGENTS.md Specification

## Contents

- [Agent-Specific File Naming](#agent-specific-file-naming)
- [Value](#value)
- [Recommended Sections](#recommended-sections)
- [Sync Rules — The Most Valuable Part](#sync-rules--the-most-valuable-part)
- [Auto-Generation Strategy](#auto-generation-strategy)
- [Document Sync Marker](#document-sync-marker)

## Agent-Specific File Naming

The agent instruction file name depends on which AI agent the project targets:

| Agent | File |
|-------|------|
| Claude | `CLAUDE.md` |
| Copilot, Roo, and all others | `AGENTS.md` |

When scaffolding with `scripts/scaffold.sh`:

- `--agent claude` → generates `CLAUDE.md`
- `--agent copilot` (default), `--agent roo`, or any other value → generates `AGENTS.md`

The content and structure is the same regardless of the file name.

## Value

AGENTS.md (or CLAUDE.md) is the AI agent's technical reference. When an agent works on the codebase, it reads
this file to:

- **Understand the big picture**: tech stack, directory structure, module roles
- **Follow conventions**: error handling, test patterns, config priority
- **Know sync rules**: which related files must be updated when code changes
- **Quick-reference**: env vars, CLI commands, API routes

## Recommended Sections

```markdown
# AGENTS.md — <Project Name>

## Project Overview        # publishable packages (name + dir + description)
## Technology Stack        # category / choice / version
## Repository Structure    # tree diagram + annotations
## Key Conventions         # manifest format, config priority, auth model
## CLI Commands            # command / description / key options
## API Routes              # method / path / auth / description (if backend)
## Sync Rules              # ← most valuable! change type → files to sync
## Integration Tests       # test file / coverage
## CI/CD & Deployment      # workflow chain + Git hooks
## Environment Variables   # var / package / default / description
## Common Commands         # dev command quick reference
## Document Sync           # sync marker (commit SHA) + update guide
```

## Sync Rules — The Most Valuable Part

Sync Rules tell the agent "when you modify X, you MUST also modify Y in the same commit".
For the canonical format and full built-in rule templates, see the
[Sync Rules section in SKILL.md](../SKILL.md#sync-rules).

Example:

```markdown
> **IMPORTANT — Shell completion sync rule:** `cli/src/commands/completion.ts` contains
> the embedded bash, zsh, fish, and powershell completion scripts. Whenever a CLI command
> or option is **added, removed, or renamed**, the completion scripts **must be updated in
> the same commit**:
>
> | Change | What to update in `completion.ts` |
> |--------|-----------------------------------|
> | New subcommand added | Add to `commands` variable (bash), `_describe` list (zsh), `complete … -a <cmd>` lines (fish) |
> | New option on a subcommand | Add to the `case` block (bash), `_arguments` list (zsh), `complete … -l <opt>` lines (fish); if it takes a value, also handle `prev` matching (bash) |
> | Option removed or renamed | Remove/rename in all three shell blocks and update `_filter_used_options` (bash) / `__fish_option_seen` guards (fish) |
> | Subcommand removed | Remove its `case` entry (bash), `args` block (zsh), and all related fish `complete` lines |
>
> Always update the corresponding test in `tests/integration/completion.test.ts`
> to assert the new flag/command is present in all affected shell scripts.
```

### Common Sync Rule Templates

| Rule | Trigger | Sync Target |
|------|---------|-------------|
| **Lint Sync** | Add/remove `lint:*` script | `scripts/pre-commit.sh` |
| **Shell Completion** | Add/remove command/option | `completion.ts` bash/zsh/fish + tests |
| **User Docs** | Add/remove command/config/env var | Corresponding skill or docs |
| **Plugin Docs** | Modify plugin API interface | Developer guide skill |

### Conditional Sync Rules

Some sync rules only apply when specific Tier 3 modules are enabled. Add these to the agent
instruction file when the corresponding feature is present in the project:

| Feature | Condition | What to add |
|---------|-----------|-------------|
| Shell Completion | `cli/src/commands/completion.ts` exists | Shell Completion sync rule — auto-injected via `--with-completion` at scaffold time |
| Project Docs | `docs/` directory exists | Docs sync rule — auto-injected by scaffold (removed with `--no-docs`) |
| Registry Docs | User-facing docs skill / `docs/` dir exists | Docs sync rule: command/config/env changes → update docs |
| Auto-Update Docs | Plugin developer guide exists | Developer guide sync rule: plugin API changes → update guide |
| Brand System | `brand.config.yaml` + `brand-inventory.yaml` exist | Brand profile sync rule: field changes → run `brand:apply` |

> **`--with-completion` shortcut**: When scaffolding with `scripts/scaffold.sh --with-completion`,
> the Shell Completion sync rule is automatically injected into the generated agent instruction
> file, enclosed in sentinel comments that are stripped during scaffold processing.

## Auto-Generation Strategy

When creating a new project with this blueprint, generate an `AGENTS.md` (or `CLAUDE.md`) skeleton:

1. `package.json` → Project Overview + Technology Stack
2. `src/commands/` scan → CLI Commands table
3. `routes/*.ts` scan → API Routes table (if backend present)
4. `VERSION` + `scripts/` → Version Management section
5. `.github/workflows/` → CI/CD section
6. Auto-inject base Sync Rules + Document Sync marker
7. `--with-completion` flag → inject Shell Completion sync rule block

**File name**: use `--agent` flag to control output file name (`claude` → `CLAUDE.md`, others → `AGENTS.md`).

## Document Sync Marker

Include a commit SHA marker so agents know when the instruction file was last reviewed:

```markdown
## Document Sync

<!-- AGENTS_MD_COMMIT: abc1234 -->

This document was last synchronized with commit `abc1234`.
```

When contributing significant changes (new commands, routes, env vars), update the relevant
sections in `AGENTS.md` (or `CLAUDE.md`) and bump the marker to the new HEAD commit.

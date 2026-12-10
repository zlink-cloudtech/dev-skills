# Project Documentation

## Standard Document Set

Every CLI project should maintain a minimal set of user-facing and developer-facing documentation.
Documents live in `docs/` at the repository root. The project `README.md` remains at the root.

### Required Documents

| Document | Path | Audience | Purpose |
|----------|------|----------|---------|
| Project README | `README.md` | All | Entry point — badges, one-liner description, install command, link to docs |
| Quick Start | `docs/quickstart.md` | Users | Install + 5-minute hands-on walkthrough |
| Configuration Reference | `docs/configuration.md` | Users / Ops | Env vars, config file fields, priority rules |
| Development Guide | `docs/dev.md` | Contributors | Prerequisites, build/test/lint commands, project structure overview |

### Conditional Documents

Include these when the corresponding feature exists in the project.

| Document | Path | Condition | Purpose |
|----------|------|-----------|---------|
| API Reference | `docs/api-reference.md` | Has Express backend | REST routes, auth model, request/response examples |
| Architecture Overview | `docs/architecture.md` | Complex system | Module relationships, data flow, design rationale |
| CI/CD Guide | `docs/ci-cd.md` | Has CI workflows | Workflow chain, secrets, publish targets |
| ADR Directory | `docs/adr/` | Team project | Architecture Decision Records (ADR-NNN-slug.md) |

## Document Naming Conventions

- All documentation files use **kebab-case**: `api-reference.md`, not `API_Reference.md`
- ADRs follow the pattern: `ADR-NNN-short-slug.md` (e.g. `ADR-001-filesystem-storage.md`)
- Keep names short and descriptive — the file name is the document's identity in cross-references

## Document Format

Every document follows a consistent structure:

```markdown
# Title — Project Name

**Status**: Stable | **Last Updated**: YYYY-MM-DD

---

## Section 1
...

## Section 2
...
```

Rules:
- **Title line**: `# <Document Title> — <Project Name>` (or just `# <Title>` for ADRs)
- **Metadata line**: Status (`Draft` / `Stable` / `Deprecated`) + last-updated date
- **Horizontal rule** after metadata, before content
- Use `##` for top-level sections, `###` for subsections
- Tables for structured reference data (env vars, commands, routes)
- Code blocks with language tags for all examples

## Template Details

### quickstart.md

Sections:
1. **Install** — global install command (`npm install -g`)
2. **Basic Usage** — 2–3 most common commands with expected output
3. **Next Steps** — links to configuration and development docs

Keep it under 100 lines. A user should go from zero to working in under 5 minutes.

### configuration.md

Sections:
1. **Overview** — one paragraph explaining the config layers
2. **Environment Variables** — table with Variable / Default / Required / Description
3. **Config File** — path, format, field table, file permissions
4. **Priority** — explicit statement: env vars > config file > defaults
5. **Project Config** (if applicable) — `.mytool.yaml` or similar batch config

### dev.md

Sections:
1. **Prerequisites** — runtime versions (Node.js, pnpm)
2. **Common Commands** — table or code block: install, build, test, lint, clean, dev
3. **Project Structure** — abbreviated tree with one-line annotations
4. **Adding a New Command** — step-by-step for the most common contribution type
5. **Testing** — how to run tests, where fixtures live, test naming conventions

### api-reference.md

Sections:
1. **Base URL** — default host + port
2. **Authentication** — token header format, public-read behavior
3. **Routes** — table with Method / Path / Auth / Description, then detailed per-route
   subsections with request/response examples

### ADR Format

```markdown
# ADR-NNN: Decision Title

**Status**: Accepted | Superseded | Deprecated
**Date**: YYYY-MM-DD

## Context
Why the decision was needed.

## Decision
What was decided.

## Consequences
Trade-offs and implications.
```

Keep ADRs short (under 50 lines). They document *why*, not *how*.

## Scaffold Integration

The scaffold script (`scripts/scaffold.sh`) generates the `docs/` directory with starter
templates. The `--with-backend` flag controls whether `api-reference.md` is included.

Generated structure:

```
docs/
├── quickstart.md          # always
├── configuration.md       # always
├── dev.md                 # always
└── api-reference.md       # --with-backend only
```

ADRs are not scaffolded — create `docs/adr/` manually when the first architectural decision
needs recording.

## Docs Sync Rule

Add this sync rule to the `## Sync Rules` section of `AGENTS.md` / `CLAUDE.md` to keep
documentation in sync with code changes:

```markdown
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
```

This rule is auto-injected by the scaffold. If the project has a `docs/` directory but the
rule is missing, add it manually.

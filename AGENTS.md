# AGENTS.md — dev-skills

Skill packages published to a [skillkit](https://github.com/zlink-cloudtech/agent-skills) registry,
plus the tooling that authors, validates and publishes them.

The platform itself (CLI + registry) lives in the `agent-skills` repository. This repository owns
skill content only.

## Repository Structure

```
dev-skills/
├── skills/<organization>/<name>/   # one skill per directory
│   ├── SKILL.md                    # required entry point
│   ├── references/                 # optional: deep-dive docs loaded on demand
│   ├── scripts/                    # optional: deterministic helpers
│   └── assets/                     # optional: templates and files copied into projects
├── lib/
│   ├── skill-frontmatter.ts        # SKILL.md parser (mirrors the platform implementation)
│   └── skill-gate.ts               # authoring + metadata gates (mirror of skill-creator/*.py)
├── tests/
│   ├── published-skills.test.ts    # every tracked skill parses as a valid manifest
│   ├── skill-creator.test.ts       # skill-creator structure, gates and Python parity
│   └── scenarios/                  # manual agent scenarios (not run by vitest)
├── scripts/push-skills.js          # batch publisher for every skills/<org>/<name>/
└── docs/push-skills.md
```

## SKILL.md Frontmatter

`SKILL.md` is the single source of truth for skill metadata:

```yaml
---
name: "<skill-name>"             # required, plain slug
description: "..."               # required
license: "MIT"                   # required
metadata:                        # everything else lives here
  organization: "<organization>" # optional owner/namespace for published refs
  author: "<author>"             # required
  version: "1.0.0"               # required, semver
  homepage: "https://..."        # required: absolute http(s) URL
  tags: []                       # optional
  files: []                      # optional: explicit file inclusion list
  draft: true                    # optional: push-skills skips drafts
---
```

Only `name`, `description` and `license` may sit at the top level. `npm test` rejects any other
top-level key, a missing `homepage`, a non-semver `version`, a name that is not a plain slug, and a
non-boolean `draft`.

Published refs are `<organization>/<name>` when `organization` is present, otherwise
`<author>/<name>`. The registry keys uploaded version by the directory's manifest values.

## Authoring Workflow

1. Create `skills/<organization>/<name>/` (lowercase, `-` separated).
2. Write `SKILL.md`: frontmatter as above, then a body that tells the agent **when** and **how** to
   use the skill. Keep it under 500 lines; move depth into `references/`.
3. Link every file in `references/` from `SKILL.md` — an unlinked file is an orphan and the test
   suite fails on it.
4. Run `npm test` and `npm run lint`.
5. Bump `metadata.version` (rule below) and publish.

## Version Bump Rule

Whenever a skill changes, `metadata.version` in its `SKILL.md` **must** be incremented in the same
commit:

| Change type | Version segment |
| --- | --- |
| Bug fix, typo, wording correction, minor clarification | **patch** (`1.0.0` → `1.0.1`) |
| New content, new section, new reference file, new capability | **minor** (`1.0.1` → `1.1.0`) |
| Breaking restructure or removal of content | **major** |

## Sync Rules

These skills describe software in other repositories, so they must be updated in the same change
that alters that software — a cross-repository rule.

> The CLI guide (`skillkit-guide`) is **not** here: it lives in `agent-skills` at
> `skills/skillkit-guide/` so it can change in the same commit as the CLI it documents.

| Skill | Must be updated when |
| --- | --- |
| `skills/zlink-cloudtech/skill-creator/` | This repository's own authoring conventions change: frontmatter schema, version bump policy, testing expectations, bundled-resource layout. Update `SKILL.md` and the `scripts/*.py` gates, then mirror the change in `lib/skill-gate.ts` — `tests/skill-creator.test.ts` fails on any verdict mismatch. |

## Commands

```bash
npm install                     # install dev dependencies
npm test                        # vitest: authoring gate + metadata gate + skill-creator suite
npm run lint                    # tsc --noEmit + prettier + markdownlint
npm run lint:all                # alias kept in CI
npm run push-skills:dry-run     # preview publishes
npm run push-skills             # publish every non-draft skill
```

`push-skills` pre-flights the run (CLI, token, registry identity, already-published versions,
drafts) and aborts before the first upload when a check fails. Drafts are skipped unless
`--include-drafts` is passed; they are confirmed interactively, or accepted with `--yes`, and are
published from a staged copy so the workspace `SKILL.md` is never rewritten. A version that is
already in the registry is skipped — bump `metadata.version` to publish a change.

```bash
npm run push-skills -- --include-drafts --yes
```

The gates need no Python interpreter; when `python3` is available (CI provisions it) the
`skill-creator` suite also runs smoke and parity checks against the shipped
`skills/zlink-cloudtech/skill-creator/scripts/*.py` helpers.

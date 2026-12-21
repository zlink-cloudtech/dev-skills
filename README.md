<div align="center">
  <h1>dev-skills</h1>

  <p>
    Skills that turn general-purpose coding agents into domain specialists —
    with the tests, gates and tooling that keep them trustworthy.
  </p>

  <p>
    <a href="https://github.com/zlink-cloudtech/dev-skills/actions/workflows/ci.yml"><img src="https://github.com/zlink-cloudtech/dev-skills/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
    <a href="package.json"><img src="https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white" alt="Node.js >= 20" /></a>
    <a href="https://registry.skills.zlink.dev"><img src="https://img.shields.io/badge/registry-skills.zlink.dev-6f42c1" alt="Registry" /></a>
  </p>

  <p>
    <a href="#overview">Overview</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#skills">Skills</a> •
    <a href="#authoring-a-skill">Authoring</a> •
    <a href="#publishing">Publishing</a>
  </p>
</div>

## Overview

`dev-skills` is the content half of the [skillkit](https://github.com/zlink-cloudtech/agent-skills)
ecosystem: a curated collection of skills for AI coding agents, plus the tests and scripts that
keep them honest. The platform itself — the `skillkit` CLI and the registry — lives in
[agent-skills](https://github.com/zlink-cloudtech/agent-skills).

A skill is a self-contained package that an agent loads on demand:

```text
skills/<organization>/<name>/
├── SKILL.md          # required: YAML frontmatter + instructions
├── references/       # optional: deep-dive docs, linked from SKILL.md
├── scripts/          # optional: deterministic helpers
└── assets/           # optional: templates copied into projects
```

Progressive disclosure is the point: `SKILL.md` stays short and tells the agent **when** and
**how** to work, while depth sits behind links the agent follows only when it needs them.

| Principle | How it is enforced |
| --- | --- |
| Canonical metadata | `npm test` rejects stray top-level keys, non-semver versions and missing homepages |
| Progressive disclosure | the body stays under 500 lines; depth moves into `references/` |
| No orphaned docs | every file in `references/` must be linked from `SKILL.md` |
| Reproducible publishing | one `SKILL.md` is the single source of truth; `push-skills` publishes from it |
| Coverage on every change | CI runs type-check, tests, Prettier and markdownlint on pushes and pull requests |

## Getting Started

### Prerequisites

- **Node.js ≥ 20** — for this repository's tooling (`npm test`, `npm run lint:all`, publishing).
- **`skillkit` CLI** — to install or publish skills. Running a skill in your agent does not need it.

```bash
npm install -g @zlink-cloudtech/skillkit
```

### Install a skill

```bash
# Install into the current project for a specific agent
skillkit download zlink-cloudtech/readme-creator --agent claude

# Or browse the whole catalog interactively
skillkit download
```

`--agent` accepts `claude`, `copilot`, `roo`, `costrict`, `hermes` or `dsh`; skills land in that
agent's directory (for example `.claude/skills/`). Add `--global` to install into your home
directory instead of the current project, or `--output <path>` to choose the location yourself.

> [!TIP]
> To keep a team in sync, declare the skills in `.skillkit.yaml` and run `skillkit sync` — every
> declared skill is installed at once.

Once installed, the agent discovers the skill automatically from its description. You can also ask
for it explicitly:

```text
Use the readme-creator skill to rewrite this project's README for GitHub.
```

### Work on this repository

```bash
npm install        # once
npm test           # authoring + metadata gates and skill suites
npm run lint:all   # tsc --noEmit + prettier + markdownlint
```

## Skills

| Skill | Ref | Version | What it does |
| --- | --- | --- | --- |
| [Skill Creator](skills/zlink-cloudtech/skill-creator/SKILL.md) | `zlink-cloudtech/skill-creator` | `2.5.1` | Design, structure, test and bulletproof new skills — frontmatter for discoverability, context-efficient resources, packaging. |
| [README Creator](skills/zlink-cloudtech/readme-creator/SKILL.md) | `zlink-cloudtech/readme-creator` | `1.1.3` | Create or rewrite professional READMEs: badges, GitHub admonitions, collapsible install sections, structure that scales. |
| [MCP Builder](skills/zlink-cloudtech/mcp-builder/SKILL.md) | `zlink-cloudtech/mcp-builder` | `1.1.4` | Build high-quality MCP servers in Python (FastMCP) or TypeScript (MCP SDK), including tool design and evaluation. |
| [Node CLI Playbook](skills/zlink-cloudtech/node-cli-playbook/SKILL.md) | `zlink-cloudtech/node-cli-playbook` | `0.19.4` | Build production-grade TypeScript CLIs (ESM + Commander.js + Vitest) with a progressive four-tier adoption path. |
| [GitLab CI](skills/gitlab/gitlab-ci-skill/SKILL.md) | `gitlab/gitlab-ci-skill` | `0.1.0` | Author, debug and optimize `.gitlab-ci.yml` pipelines — local validation with `glci`, caching, images and CI/CD Catalog components. |
| [China Mirror Config](skills/zlink-cloudtech/china-mirror-config/SKILL.md) | `zlink-cloudtech/china-mirror-config` | `0.3.3` | Configure TUNA mirrors for apt, PyPI, npm and more in China network environments, with preview and verification steps. |

> [!NOTE]
> `node-cli-playbook` is marked `draft: true`, so the batch publisher skips it unless you pass
> `--include-drafts`.

## Authoring a Skill

1. Create `skills/<organization>/<name>/` — lowercase, separated by `-`.
2. Add a `SKILL.md` with canonical frontmatter:

```yaml
---
name: "my-skill"
description: "What the skill does and when an agent should load it."
license: "MIT"
metadata:
  organization: "my-org"
  author: "my-org"
  version: "1.0.0"
  homepage: "https://github.com/my-org/my-project"
  tags: ["example"]
  draft: true
---
```

3. Put depth in `references/` (or `scripts/` and `assets/`) and link every file from `SKILL.md`.
4. Keep the body under 500 lines.
5. Run `npm test` and `npm run lint:all`.
6. Bump `metadata.version` in the same change — see the rule below.

Only `name`, `description` and `license` may sit at the top level; everything else belongs under
`metadata`. Published refs are `<organization>/<name>` when an organization is present, otherwise
`<author>/<name>`. A skill with `draft: true` is skipped by the batch publisher.

### Version bumps

| Change | Segment |
| --- | --- |
| Bug fix, typo, wording correction, minor clarification | **patch** (`1.0.0` → `1.0.1`) |
| New content, section, reference file or capability | **minor** (`1.0.1` → `1.1.0`) |
| Breaking restructure or removal | **major** (`1.1.0` → `2.0.0`) |

> [!IMPORTANT]
> A skill change and its version bump belong in the same commit. The gates in `npm test` also run
> against this repository's own conventions: changing them means updating both the Python gates
> and their TypeScript mirror in `lib/skill-gate.ts`.

## Publishing

```bash
npm run push-skills:dry-run                    # preview every publishable skill
npm run push-skills                            # publish all non-draft skills
npm run push-skills -- --parallel=4            # publish concurrently
npm run push-skills -- --include-drafts --yes  # also promote drafts, no prompts
skillkit publish skills/zlink-cloudtech/readme-creator  # publish a single skill
```

Before uploading anything, `push-skills` pre-flights the run — CLI present, token configured,
registry reachable, versions not already published, drafts confirmed — and aborts with exit code
`1` instead of failing halfway through a batch. A version already in the registry is skipped:
bump `metadata.version` to publish again.

Skills marked `draft: true` are skipped by default. `--include-drafts` promotes them, asking once
per draft on a terminal; add `--yes` for CI. A promoted draft is published from a staged copy
whose `draft` flag is `false`, so the workspace `SKILL.md` is never rewritten.

Credentials resolve in order: `--registry` / `--token` flags, then `SKILLKIT_REGISTRY` /
`SKILLKIT_TOKEN`, then `~/.skillkitrc.json`, then the built-in defaults.

```bash
skillkit config set-token <your-token>
# or, for one run:
SKILLKIT_TOKEN=<your-token> npm run push-skills
```

> [!TIP]
> Run the dry-run first: it lists every discovered skill (marking drafts) and warns about
> directories it skips because their `SKILL.md` is missing required fields.

## Repository Layout

```text
dev-skills/
├── skills/<organization>/<name>/   # one skill per directory
├── lib/                            # frontmatter parser + authoring/metadata gates
├── tests/                          # vitest suites + manual agent scenarios
├── scripts/push-skills.js          # batch publisher
└── .github/workflows/ci.yml        # type-check, tests, Prettier, markdownlint
```

## Contributing

Contributions are welcome — new skills, sharper instructions, or fixes to the gates.

1. Read [AGENTS.md](AGENTS.md) for the full authoring conventions.
2. Branch from `main` and keep one logical change per branch.
3. Bump the affected skill's `metadata.version` in the same commit.
4. Run `npm test` and `npm run lint:all` before opening a pull request.

CI provisions Python 3.12 so the `skill-creator` suite can also smoke-test and parity-check the
shipped Python helpers; the gates themselves need no Python interpreter.

## Resources

- [agent-skills](https://github.com/zlink-cloudtech/agent-skills) — the `skillkit` CLI and registry
- [Registry](https://registry.skills.zlink.dev) — published skills
- [tests/README.md](tests/README.md) — how the automated and manual test layers work

## License

Released under the [MIT License](LICENSE). Individual skills may carry their own terms — check the
`license` field in each `SKILL.md` and any bundled `LICENSE` files.

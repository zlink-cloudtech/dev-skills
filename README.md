# dev-skills

Development skills for AI coding agents, plus the tooling that authors, validates and
publishes them to a [skillkit](https://github.com/zlink-cloudtech/agent-skills) registry.

Every skill is a self-contained package: a `SKILL.md` with YAML frontmatter, plus optional
`references/`, `scripts/` and `assets/` directories. Agents load the skill body and read the
bundled resources on demand.

## Skills

| Skill | Ref | Version | Description |
| --- | --- | --- | --- |
| `mcp-builder` | `zlink-cloudtech/mcp-builder` | 1.1.4 | Guide for creating high-quality MCP (Model Context Protocol) servers that enable LLMs to interact with external services through well-designed tools. Use when building MCP servers to integrate external APIs or services, whether in Python (FastMCP) or Node/TypeScript (MCP SDK). |
| `skill-creator` | `zlink-cloudtech/skill-creator` | 2.5.1 | Creates and improves AI agent skills with specialized knowledge, workflows, or tool integrations. Use when (1) creating a new skill from scratch, (2) updating or iterating on an existing skill, (3) writing SKILL.md frontmatter and description for discoverability, (4) deciding how to structure scripts, references, and assets for context efficiency, (5) testing or bulletproofing a discipline-enforcing skill against rationalization, or (6) packaging a skill for distribution. |
| `gitlab-ci-skill` | `gitlab/gitlab-ci-skill` | 0.1.0 | Use this skill whenever the user wants to author, debug, or optimize a GitLab CI/CD pipeline. Triggers include creating a `.gitlab-ci.yml` from scratch in any repository, adding a job to an existing pipeline, validating `.gitlab-ci.yml` locally, debugging a failing GitLab pipeline (by URL or pasted log) or a failing `glci run`, suggesting CI/CD Catalog components, picking the right image or cache configuration, and general questions about GitLab CI syntax or best practices. This skill works for users with or without a GitLab account, including those new to GitLab. Use it the moment a user mentions GitLab CI, `.gitlab-ci.yml`, pipelines, or stages in a non-GitHub context. |
| `china-mirror-config` | `zlink-cloudtech/china-mirror-config` | 0.3.2 | Helps configure software mirrors in China network environments. Based on Tsinghua TUNA help pages, it guides navigation, decision-making, configuration preview, and execution for various software sources, package managers, or system mirrors. |
| `node-cli-playbook` | `zlink-cloudtech/node-cli-playbook` | 0.19.2 | Playbook for building production-grade Node.js CLI tools with TypeScript (ESM + Commander.js + Vitest). Use when (1) scaffolding a new CLI project from scratch, (2) adding interactive prompts, error handling, or config persistence to an existing CLI, (3) setting up monorepo structure with CI/CD and version management, (4) implementing shell completion, auto-updates, or a private registry backend, or (5) running a guided init to scaffold a verified, zero-failure project skeleton from a natural-language description. Provides progressive 4-tier adoption — start with Tier 1 foundations and add tiers as the project grows. NOT for: Python/Go/Rust CLI tools, Deno or Bun runtimes, or non-Commander CLI frameworks (yargs, oclif, meow). |
| `readme-creator` | `zlink-cloudtech/readme-creator` | 1.1.2 | Create comprehensive, professional README.md files for software projects. Use when users want to (1) create a new README from scratch, (2) improve or rewrite an existing README, (3) add specific sections like badges, installation, or usage examples, or (4) follow best practices for GitHub project documentation. |

## Install

```bash
# install into the current project (agent-specific directory)
skillkit download zlink-cloudtech/node-cli-playbook --agent claude

# interactive picker over the whole catalog
skillkit download
```

## Related repositories

- [agent-skills](https://github.com/zlink-cloudtech/agent-skills) — the `skillkit` CLI and the registry.
  Its own CLI guide lives there as `skills/skillkit-guide/` so it changes in the same commit as the CLI.

## Authoring

```bash
npm install          # once
npm test             # authoring gate + metadata gate over every skill
npm run lint         # tsc + prettier + markdownlint
```

Add a skill as `skills/<organization>/<name>/` with a `SKILL.md` whose frontmatter follows the
schema in [AGENTS.md](./AGENTS.md). `npm test` fails when a manifest is not canonical
(fields outside `metadata`, missing `homepage`, invalid semver, ...).

## Publish

```bash
npm run push-skills:dry-run          # preview every publishable skill
npm run push-skills                  # publish all non-draft skills
npm run push-skills -- --parallel=4  # publish concurrently
npm run push-skills -- --include-drafts --yes  # also promote drafts
skillkit publish skills/<org>/<name> # publish one skill
```

`push-skills` reads the registry URL and token from `SKILLKIT_REGISTRY` / `SKILLKIT_TOKEN`, then
`~/.skillkitrc.json`. Before uploading anything it pre-flights the run — CLI, token, registry,
already-published versions, drafts — and aborts with exit code `1` instead of failing per skill.
Skills marked `draft: true` are skipped unless `--include-drafts` is passed; a promoted draft is
published from a staged copy, so the workspace `SKILL.md` keeps its draft flag. See
[docs/push-skills.md](./docs/push-skills.md).

## Layout

```
dev-skills/
├── skills/<organization>/<name>/   # SKILL.md + references/ scripts/ assets/
├── lib/                            # frontmatter parser + authoring/metadata gates
├── tests/                          # vitest suites and manual agent scenarios
├── scripts/push-skills.js          # batch publisher
├── docs/push-skills.md
└── .github/workflows/ci.yml        # lint + test on push/PR
```

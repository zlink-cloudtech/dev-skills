# Sync Rules Reference

A **sync rule** is an instruction block placed in `AGENTS.md` / `CLAUDE.md` that tells an AI agent:
"when you change X, you **must** also update Y **in the same commit**."
Sync rules prevent documentation drift and enforce cross-artifact consistency.

---

## Canonical Format

Every sync rule follows this exact markup structure:

```markdown
> **IMPORTANT — <Name> sync rule:** <one sentence describing when the rule fires and the policy>:
>
> | Change | What to update in `<file>` |
> |--------|----------------------------|
> | <trigger description> | <what to do> |
> | <trigger description> | <what to do> |
>
> [Optional: enforcement note, e.g. "Always add a test for..."]
```

Format rules:

- Header uses `**IMPORTANT — <Name> sync rule:**` — bold, Title Case name, colon at end
- Every line (including blank separator lines) starts with `>`
- The change table always uses `| Change | What to update in \`<file>\` |` as headers

---

## Built-In Sync Rules

The two rules below are included automatically by the scaffold. Copy them verbatim into the
`## Sync Rules` section of your `AGENTS.md` / `CLAUDE.md`.

**Lint Sync Rule** — always included. Keeps `scripts/pre-commit.sh` in sync with `lint:*` scripts.

```markdown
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
> | `pnpm lint:md` | Markdown lint (`markdownlint-cli2`) |
```

**Shell Completion Sync Rule** — included when `cli/src/commands/completion.ts` exists (`--with-completion` at
scaffold time, or injected later). Keeps the embedded bash/zsh/fish/powershell scripts in sync with the CLI surface.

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

---

## Custom Sync Rules

Add these when the corresponding artifact exists in the project:

| Feature | Condition | Trigger | Sync target |
|---------|-----------|---------|-------------|
| Project docs (`docs/` dir) | `docs/` directory exists | Command/config/env var/route added or removed | `quickstart.md`, `configuration.md`, `api-reference.md` in `docs/` |
| User-facing docs skill | A skill under `skills/` documents the CLI | Command/config/env var added or removed | `SKILL.md` + `references/cli-commands.md` in the skill |
| Developer guide skill | A skill documents a plugin API | Plugin interface modified | Interface tables and code examples in the guide skill |
| Skill content | Any skill under `skills/` or `skills.local/` | Any modification | Bump `version` in `SKILL.md` frontmatter (patch / minor / major) |
| Brand profiles | `brand.config.yaml` + `brand-inventory.yaml` exist | Profile field added or removed | Run `brand:apply` after the field change |

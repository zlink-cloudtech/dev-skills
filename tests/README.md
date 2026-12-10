# tests/

Skill quality tests, split into two layers:

## `*.test.ts` — Automated structural tests (run by CI)

Vitest tests that validate skill files without executing an agent. Each test file covers one skill and checks:

- Required files exist (`SKILL.md`)
- Frontmatter is valid (required fields, naming convention, description length)
- Description does not summarize workflow (prevents agents from short-circuiting SKILL.md)
- SKILL.md body is under 500 lines
- All markdown links resolve to existing files
- No orphaned reference files (every file in `references/` is linked from SKILL.md)
- No extraneous documentation files (`README.md`, `CHANGELOG.md`, etc.)

Run with the rest of the test suite:

```bash
pnpm test
```

The skill-authoring and metadata gates live in [`../lib/skill-gate.ts`](../lib/skill-gate.ts):
a TypeScript mirror of the helpers bundled with the `skill-creator` skill, built on `js-yaml`.
`npm test` therefore needs **no Python interpreter**. When `python3` is available (CI provisions
it), `skill-creator.test.ts` additionally runs smoke and parity checks against the shipped
`scripts/*.py` helpers; without it those four checks self-skip.

## `scenarios/` — Manual agent test scenarios (not run by CI)

Markdown checklists describing end-to-end scenarios that must be run manually with a **fresh subagent**. They serve as:

- **Regression checklist** when a skill's content changes
- **Acceptance criteria** for the skill's real-world behavior
- **Living documentation** of expected agent behavior per use case

These files are intentionally not executed by vitest. To test a scenario, open a new agent conversation with no prior context and follow the prompts in the scenario file.

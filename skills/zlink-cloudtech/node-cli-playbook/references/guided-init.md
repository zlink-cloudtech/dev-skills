# Guided Init Protocol

Six-phase protocol for scaffolding a verified, zero-failure Node.js CLI project skeleton.
**Do not run `scaffold.sh` immediately.** Execute all phases in order; do not skip Phase E.

---

## Phase A — Requirements Interview

**Step 1 — Parse signals from the user's description before asking questions:**

| Keyword / phrase in description | Implied decision |
|---------------------------------|-----------------|
| "upload", "download", "registry", "server", "backend", "API" | Q6 `--with-backend` = yes |
| "tab completion", "shell completion", "bash", "zsh", "fish" | Q9 `--with-completion` = yes |
| "minimal", "simple", "lightweight", "小工具" | Q10–Q11 default = no |
| "team project", "CI/CD", "E2E test", "pipeline" | Q10 Docker sandbox = suggest yes |
| Explicit subcommand names (e.g. "deploy", "build", "sync") | Collect for Phase D stub creation |

**Step 2 — Ask in two batches.** Pre-fill inferred values; ask the user to confirm or override.

**Batch 1 — Identity (always required):**

| # | Question | Maps to | Default |
|---|----------|---------|---------|
| Q1 | Project name (kebab-case, e.g. `deploy-tool`) | `--name` | — required |
| Q2 | npm scope (e.g. `@myorg`) | `--scope` | — required |
| Q3 | Output directory | `--output` | `./<name>` |
| Q4 | One-sentence description of the CLI's purpose (also used to extract subcommand candidates) | `package.json` description + Phase D stubs | — required |
| Q5 | Target AI agent for the instruction file (`copilot` / `claude` / `roo`) | `--agent` | `copilot` |

**Batch 2 — Module selection (pre-fill inferred answers; confirm or override):**

| # | Question | Maps to | Default |
|---|----------|---------|---------|
| Q6 | Include Express backend package? | `--with-backend` | no |
| Q7 | Include Vitest integration-tests package? | `--with-tests` | yes |
| Q8 | Generate `docs/` directory? | omit `--no-docs` | yes |
| Q9 | Add shell completion (bash/zsh/fish/powershell)? | `--with-completion` | no |
| Q10 | Add Docker sandbox for isolated E2E testing? | Phase D: [tier2-sandbox.md](tier2-sandbox.md) | no |
| Q11 | *(only if Q6 = yes AND Q10 = yes)* Add Kind/K8s sandbox extension? | Phase D: [tier2-sandbox-kind.md](tier2-sandbox-kind.md) | no |

**Skip rules:**

- Q11 is only asked when both Q6 = yes and Q10 = yes.
- If the user said "minimal" or "simple", default Q9–Q11 to no.

---

## Phase B — Confirmation

Present a summary before running anything:

```
Project:      my-tool  (@myorg/my-tool)
Output:       ./my-tool
Agent file:   AGENTS.md  (copilot)
Description:  "A CLI for deploying apps to Kubernetes"
Stubs:        deploy, rollback, status  ← extracted from description

Scaffold flags:
  bash scripts/scaffold.sh \
    --name my-tool --scope @myorg --output ./my-tool \
    --agent copilot --with-backend --with-tests

Post-scaffold:
  D1 subcommand stubs: deploy, rollback, status
  D2 Docker sandbox
```

Ask the user to confirm or adjust. Do not proceed until confirmed.

---

## Phase C — Scaffold Execution

Run from the playbook's `scripts/` directory (adjust path as needed):

```bash
bash <skill-dir>/scripts/scaffold.sh \
  --name <name> \
  --scope <scope> \
  [--output <output>] \
  [--agent <agent>] \
  [--with-backend] \
  [--with-tests] \
  [--with-completion] \
  [--no-docs]
```

Include `--no-docs` only when Q8 = no. Include each other optional flag only when the corresponding
question was answered yes. After the script exits, verify the output directory exists and contains
expected top-level files (`VERSION`, `package.json`, `pnpm-workspace.yaml`, `cli/`).

---

## Phase D — Post-Scaffold Enhancements

Apply in tier order after `scaffold.sh` completes.

**D1 — Subcommand stubs** *(for each name collected in Phase A — always apply when names were found)*

For each subcommand `<cmd>`, create `cli/src/commands/<cmd>.ts`:

```typescript
// Example for command "deploy" → file deploy.ts, function registerDeploy
import type { Command } from "commander";

export function registerDeploy(program: Command): void {
  program
    .command("deploy")
    .description("TODO: describe deploy")
    .action(async () => {
      console.log("deploy: not yet implemented");
    });
}
```

Naming convention: function `register<Cmd>` where `<Cmd>` is PascalCase of the command name
(e.g. `deploy` → `registerDeploy`, file `deploy.ts`).

Then in `cli/src/index.ts`, add the import at the top and call before `await program.parseAsync(process.argv)`:

```typescript
import { registerDeploy } from "./commands/deploy.js";
// …
registerDeploy(program);
```

Each stub must compile cleanly — no `any`, no unused imports.

**D2 — Docker Sandbox** *(if Q10 = yes)*

Read [tier2-sandbox.md](tier2-sandbox.md) in full, then implement the `sandbox/` directory and
`sandbox/sandbox.sh` entry-point in the generated project.

**D3 — Kind/K8s sandbox extension** *(if Q11 = yes)*

Read [tier2-sandbox-kind.md](tier2-sandbox-kind.md) in full, then extend the sandbox with Kind
cluster provisioning.

---

## Phase E — Full Verification

Run inside `<output>/`. **Every applicable step must exit 0 before Phase F.** On any failure:
diagnose → fix files in the generated project → re-run the failing step → confirm it now passes.
Do not skip steps.

| Step | Command | Required when |
|------|---------|---------------|
| Install | `pnpm install` | always |
| Build | `pnpm build` | always |
| Type-check | `pnpm lint` | always |
| ESLint | `pnpm lint:eslint` | always |
| Prettier | `pnpm lint:prettier` | always |
| Markdown | `pnpm lint:md` | always |
| Tests | `pnpm test` | `--with-tests` was included |
| Sandbox smoke | `bash sandbox/sandbox.sh` | D2 was applied |
| Kind smoke | Kind cluster creation test | D3 was applied |

Declare the scaffold complete only when the full applicable set passes.

---

## Phase F — Summary

Report to the user:

- **Packages created:** paths of `cli/`, `backend/` (if included), `tests/` (if included)
- **Subcommand stubs:** path of each `cli/src/commands/<cmd>.ts` created in D1
- **Enabled modules by tier:**
  - Tier 1: Foundation (always)
  - Tier 2: list of enabled — documentation, tests, backend, sandbox, Kind
  - Tier 3: list of enabled — shell completion
  - Tier 4: agent instruction file (`AGENTS.md` / `CLAUDE.md`)
- **Available for later adoption:** auto-update, brand system, private registry, registry sandbox
- **Key files to edit first:**
  - `cli/src/commands/<cmd>.ts` → implement stub business logic
  - `cli/src/index.ts` → register additional subcommands
  - `<AGENT_FILE>` → add project-specific sync rules
- **Run next:** `cd <output> && pnpm install && pnpm build`

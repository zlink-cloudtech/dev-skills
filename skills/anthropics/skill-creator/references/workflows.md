# Workflow Patterns

## Sequential Workflows

For complex tasks, break operations into clear, sequential steps. It is often helpful to give Claude an overview of the process towards the beginning of SKILL.md:

```markdown
Filling a PDF form involves these steps:

1. Analyze the form (run analyze_form.py)
2. Create field mapping (edit fields.json)
3. Validate mapping (run validate_fields.py)
4. Fill the form (run fill_form.py)
5. Verify output (run verify_output.py)
```

## Conditional Workflows

For tasks with branching logic, guide Claude through decision points:

```markdown
1. Determine the modification type:
   **Creating new content?** → Follow "Creation workflow" below
   **Editing existing content?** → Follow "Editing workflow" below

2. Creation workflow: [steps]
3. Editing workflow: [steps]
```

## Script-First Workflows

When a workflow is deterministic and repeatable, prefer implementing it as a script over describing it in SKILL.md prose. This improves controllability and reduces context consumption.

**Before (prose-heavy, ~40 lines in SKILL.md):**

```markdown
## Validate Dockerfile

1. Open the Dockerfile and check that FROM uses a pinned digest
2. Ensure no RUN commands use `apt-get` without `--no-install-recommends`
3. Verify COPY instructions appear after all RUN layers
4. Check that the final stage runs as non-root (USER directive exists)
5. Ensure HEALTHCHECK is defined
... (20 more detailed rules)
```

**After (script, 2 lines in SKILL.md):**

```markdown
## Validate Dockerfile

Run `scripts/validate_dockerfile.py <path>` to validate. Fix any reported issues.
```

All the rules now live in the script — deterministic, testable, and zero context cost.

**When to choose scripts over prose:**

- The workflow involves no ambiguity or judgment calls
- The same steps would be rewritten identically every time
- The logic can be fully expressed as conditionals and file operations

## Reference Branching Workflows

When a workflow has multiple complex branches, keep only the decision tree in SKILL.md and move each branch's details into a separate reference file.

**Example — deployment skill with environment-specific strategies:**

```markdown
## Deploy

1. Determine target environment:
   - **Local development** → Read [references/kind-local.md](references/kind-local.md) and follow its steps
   - **Staging (EKS)** → Read [references/eks-staging.md](references/eks-staging.md) and follow its steps
   - **Production (EKS)** → Read [references/eks-production.md](references/eks-production.md) and follow its steps

2. After deployment, verify with `scripts/smoke_test.sh`
```

Each reference file contains the full procedure for that environment (~50–100 lines each). Claude loads only the relevant one, saving context for the branches not taken.

**When to split into references:**

- A branch's instructions exceed roughly 30 lines
- Each branch represents an independent technical approach
- Branches are mutually exclusive (user follows only one per invocation)
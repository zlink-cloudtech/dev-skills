---
name: skill-creator
description: Creates and improves AI agent skills with specialized knowledge, workflows, or tool integrations. Use when (1) creating a new skill from scratch, (2) updating or iterating on an existing skill, (3) writing SKILL.md frontmatter and description for discoverability, (4) deciding how to structure scripts, references, and assets for context efficiency, (5) testing or bulletproofing a discipline-enforcing skill against rationalization, or (6) packaging a skill for distribution.
license: Complete terms in LICENSE.txt
metadata:
  organization: zlink-cloudtech
  author: Homqyy(Github)
  version: "2.5.1"
  homepage: https://github.com/zlink-cloudtech/dev-skills
  tags:
    - skill
    - development
    - guide
    - integration
    - agents
---

# Skill Creator

Guide for creating effective, tested, and discoverable skills.

## About Skills

Skills are modular packages that extend Agents capabilities with specialized knowledge, workflows, and tools — transforming a general-purpose agent into a domain specialist.

**Skills provide:** Specialized workflows, tool integrations, domain expertise, bundled resources (scripts, references, assets).

**Skills are NOT:** Narratives about how a problem was solved once, or standard practices well-documented elsewhere.

### When to Create a Skill

**Create when:**
- Technique wasn't intuitively obvious
- Pattern applies broadly (not project-specific)
- You'd reference this again across projects
- Others would benefit from this knowledge

**Don't create for:**
- One-off solutions
- Project-specific conventions (put in project config instead)
- Mechanical constraints enforceable with tooling (automate it — save skills for judgment calls)

### Skill Types

| Type | Examples | Description |
|------|----------|-------------|
| **Technique** | condition-based-waiting, root-cause-tracing | Concrete method with steps to follow |
| **Pattern** | flatten-with-flags, test-invariants | Way of thinking about problems |
| **Reference** | API docs, syntax guides | Documentation and specifications |
| **Discipline** | TDD enforcement, verification requirements | Rules that resist rationalization under pressure |

Different types need different testing and writing approaches. See [references/testing-skills.md](references/testing-skills.md) for type-specific testing guidance.

## Core Principles

### Concise is Key

The context window is a public good. Skills share the context window with everything else Agents needs: system prompt, conversation history, other Skills' metadata, and the actual user request.

**Default assumption: Agents is already very smart.** Only add context Agents doesn't already have. Challenge each piece of information: "Does Agents really need this explanation?" and "Does this paragraph justify its token cost?"

Prefer concise examples over verbose explanations.

### Set Appropriate Degrees of Freedom

Match the level of specificity to the task's fragility and variability:

**High freedom (text-based instructions)**: Use when multiple approaches are valid, decisions depend on context, or heuristics guide the approach.

**Medium freedom (pseudocode or scripts with parameters)**: Use when a preferred pattern exists, some variation is acceptable, or configuration affects behavior.

**Low freedom (specific scripts, few parameters)**: Use when operations are fragile and error-prone, consistency is critical, or a specific sequence must be followed.

Think of Agents as exploring a path: a narrow bridge with cliffs needs specific guardrails (low freedom), while an open field allows many routes (high freedom).

### Context Budget Optimization

Maximize behavioral controllability while minimizing context consumption. Apply in priority order:

**1. Template-First:** When output has a highly fixed structure with only a few variable parts, extract it into an `assets/` template file. Agents copies and fills the template instead of regenerating from instructions each time.

- *Signal:* Across multiple invocations, the majority of the output structure and text stays the same — only a few fields change.
- *Example:* A Helm `values.yaml` skeleton where only image tag and replica count vary → store as `assets/values.template.yaml`.

**2. Script-First:** When a behavior is deterministic and repeatable, implement it as a script rather than describing it in prose. Scripts are more controllable and drastically reduce SKILL.md instruction length.

- *Signal:* The workflow can be fully described with conditionals and file operations, requiring no Agent reasoning or judgment.
- *Example:* A Docker multi-stage build validation that checks Dockerfile structure and layer order → `scripts/validate_dockerfile.py` instead of a 40-line instruction block.

**3. Reference Branching:** When a workflow has multiple complex branches, extract each branch's detailed instructions into a separate `references/` file. SKILL.md retains only the branching logic and pointers.

- *Signal:* A branch's instructions exceed roughly 30 lines or involve an independent technical approach.
- *Example:* A deployment skill with different strategies per environment → `references/kind-local.md`, `references/eks-production.md` — SKILL.md only contains the decision tree for choosing which reference to load.

These strategies compound: a skill that templates its output, scripts its fixed steps, and splits branches into references can deliver reliable results with a fraction of the context cost compared to an all-prose SKILL.md.

> **Note:** These three strategies answer *where* content lives. Once you've decided content belongs in SKILL.md prose, see [references/token-efficiency.md](references/token-efficiency.md) for techniques on making that prose itself as concise as possible.

### Anatomy of a Skill

Every skill consists of a required SKILL.md file and optional bundled resources:

```
skill-name/
├── SKILL.md (required)
│   ├── YAML frontmatter (required)
│   │   ├── name: (required, top level)
│   │   ├── description: (required, top level)
│   │   ├── license: (required, top level)
│   │   └── metadata: (required fields: organization, author, version, homepage)
│   └── Markdown instructions (required)
└── Bundled Resources (optional)
    ├── scripts/          - Executable code (Python/Bash/etc.)
    ├── references/       - Documentation intended to be loaded into context as needed
    └── assets/           - Files used in output (templates, icons, fonts, etc.)
```

#### SKILL.md (required)

Every SKILL.md consists of:

- **Frontmatter** (YAML): Contains `name`, `description`, and `license` at the top level, plus a `metadata` mapping for everything else (`organization`, `author`, `version`, `homepage`, `tags`, `files`, `draft`). Agents read `name` and `description` to decide when the skill applies, so it is very important to be clear and comprehensive in describing what the skill is and when it should be used.
- **Body** (Markdown): Instructions and guidance for using the skill. Only loaded AFTER the skill triggers (if at all).

#### Bundled Resources (optional)

##### Scripts (`scripts/`)

Executable code (Python/Bash/etc.) for tasks that require deterministic reliability or are repeatedly rewritten.

- **When to include**: When the same code is being rewritten repeatedly or deterministic reliability is needed
- **Example**: `scripts/rotate_pdf.py` for PDF rotation tasks
- **Benefits**: Token efficient, deterministic, may be executed without loading into context
- **Note**: Scripts may still need to be read by Claude for patching or environment-specific adjustments

##### References (`references/`)

Documentation and reference material intended to be loaded as needed into context to inform Claude's process and thinking.

- **When to include**: For documentation that Claude should reference while working
- **Examples**: `references/finance.md` for financial schemas, `references/mnda.md` for company NDA template, `references/policies.md` for company policies, `references/api_docs.md` for API specifications
- **Use cases**: Database schemas, API documentation, domain knowledge, company policies, detailed workflow guides
- **Benefits**: Keeps SKILL.md lean, loaded only when Claude determines it's needed
- **Best practice**: If files are large (>10k words), include grep search patterns in SKILL.md
- **Avoid duplication**: Information should live in either SKILL.md or references files, not both. Prefer references files for detailed information unless it's truly core to the skill—this keeps SKILL.md lean while making information discoverable without hogging the context window. Keep only essential procedural instructions and workflow guidance in SKILL.md; move detailed reference material, schemas, and examples to references files.

##### Assets (`assets/`)

Files not intended to be loaded into context, but rather used within the output Claude produces.

- **When to include**: When the skill needs files that will be used in the final output
- **Examples**: `assets/logo.png` for brand assets, `assets/slides.pptx` for PowerPoint templates, `assets/frontend-template/` for HTML/React boilerplate, `assets/font.ttf` for typography
- **Use cases**: Templates, images, icons, boilerplate code, fonts, sample documents that get copied or modified
- **Benefits**: Separates output resources from documentation, enables Claude to use files without loading them into context

#### What to Not Include in a Skill

A skill should only contain essential files that directly support its functionality. Do NOT create extraneous documentation or auxiliary files, including:

- README.md
- INSTALLATION_GUIDE.md
- QUICK_REFERENCE.md
- CHANGELOG.md
- etc.

The skill should only contain the information needed for an AI agent to do the job at hand. It should not contain auxilary context about the process that went into creating it, setup and testing procedures, user-facing documentation, etc. Creating additional documentation files just adds clutter and confusion.

### Progressive Disclosure Design Principle

Skills use a three-level loading system to manage context efficiently:

1. **Metadata (name + description)** - Always in context (~100 words)
2. **SKILL.md body** - When skill triggers (<5k words)
3. **Bundled resources** - As needed by Claude (Unlimited because scripts can be executed without reading into context window)

#### Progressive Disclosure Patterns

- Keep SKILL.md body under 500 lines; split into reference files when approaching the limit.
- Keep only core workflow and selection guidance in SKILL.md; move variant-specific details into references.
- Keep all references one level deep from SKILL.md; add a TOC for reference files >100 lines.

For concrete examples (high-level guide, domain-split, conditional details), see [references/progressive-disclosure.md](references/progressive-disclosure.md).

## Skill Creation Process

1. **Understand** the skill with concrete examples
2. **Plan** reusable skill contents (scripts, references, assets)
3. **Initialize** the skill (run `scripts/init_skill.py`)
4. **Write** the skill (implement resources and SKILL.md)
5. **Test** the skill (verify it works under pressure)
6. **Package** the skill (run `scripts/package_skill.py`)
7. **Iterate** based on real usage

Follow these steps in order. Skip only with a clear reason.

### Step 1: Understand with Concrete Examples

Clearly understand how the skill will be used through direct user examples or generated examples validated with feedback.

Key questions:
- "What functionality should this skill support?"
- "Can you give examples of how it would be used?"
- "What would a user say that should trigger this skill?"

Start with the most important questions; follow up as needed. Conclude when you have a clear sense of the functionality.

### Metadata-First Gate

Before creating a new skill or updating an existing one, stop and verify that the required metadata and intent inputs are available.

If required metadata is missing or ambiguous, stop and collect it before creating, rewriting, or packaging the skill.

This gate applies to both new skills and updates to existing, non-compliant skills.

Minimum required information to collect:
- `name` (top level) - plain skill slug, not `organization/name`
- `description` (top level) - trigger conditions only
- `license` (top level) - license string required by the manifest
- `metadata.organization` - owning namespace or organization
- `metadata.author` - author or maintainer attribution; a plain handle (`homqyy`) or a display name with the platform in parentheses (`Homqyy(Github)`)
- `metadata.version` - semver for the skill release
- `metadata.homepage` - canonical absolute http(s) URL for the skill or its project
- `skill goal / scenario` - what problem the skill solves and when it should trigger

For updates to an existing skill:
- Read the existing `SKILL.md` first.
- Keep any already-correct metadata.
- Collect only the missing, malformed, or ambiguous fields before editing.

Use `scripts/check_metadata.py <path-to-SKILL.md-or-skill-dir>` for a deterministic gate on frontmatter completeness. If the script reports missing or malformed metadata, fix those gaps before continuing. Both bundled validators (`check_metadata.py` and `quick_validate.py`) run on the Python standard library alone, so no `pip install` is needed on a fresh machine or CI runner.

### Step 2: Plan Reusable Contents

For each concrete example, analyze:
1. How to execute from scratch
2. What scripts, references, and assets would help when executing repeatedly

| Resource need | Solution |
|--------------|----------|
| Same code rewritten each time | `scripts/` (e.g., `scripts/rotate_pdf.py`) |
| Same boilerplate each time | `assets/` (e.g., `assets/hello-world/` template) |
| Re-discovering schemas/specs each time | `references/` (e.g., `references/schema.md`) |

**Script identification checklist** — for every helper function or recurring code block, ask:
- "Will an agent rewrite this function from scratch each time?" → Yes → `scripts/`
- "Is this a deterministic, reusable utility with no agent reasoning required?" → Yes → `scripts/`

Default to extracting reusable code to `scripts/` rather than embedding it inline in SKILL.md.

### Step 3: Initialize the Skill

At this point, it is time to actually create the skill.

Skip this step only if the skill being developed already exists, and iteration or packaging is needed. In this case, continue to the next step.

Do not run initialization until the Metadata-First Gate is satisfied. If the user has not provided enough information for the required metadata, ask for it first.

When creating a new skill from scratch, always run the `init_skill.py` script. The script conveniently generates a new template skill directory that automatically includes everything a skill requires, making the skill creation process much more efficient and reliable.

Usage:

```bash
scripts/init_skill.py <skill-name> --path <output-directory>
```

The script:

- Creates the skill directory at the specified path
- Generates a SKILL.md template with proper frontmatter and TODO placeholders
- Creates example resource directories: `scripts/`, `references/`, and `assets/`
- Adds example files in each directory that can be customized or deleted

After initialization, customize or remove the generated SKILL.md and example files as needed.

### Step 4: Write the Skill

Remember: the skill is created for **another instance of Agents** to use. Include information that would be beneficial and non-obvious.

#### 4a. Implement Reusable Resources

Start with `scripts/`, `references/`, and `assets/` files identified in Step 2. Test added scripts by actually running them. Delete unused example files from initialization.

If metadata quality is part of the workflow, include a small helper such as `scripts/check_metadata.py` so future agents can detect missing required fields and receive concrete suggestions instead of relying on prose alone.

#### 4b. Write the Frontmatter

**Critical rule: `description` = triggering conditions ONLY, never workflow summary.** A summary description causes Agents to follow it as a shortcut instead of reading the full SKILL.md body.

```yaml
# GOOD
description: Extract text and tables from PDF files, fill forms, merge documents. Use when working with PDF files or when the user mentions PDFs, forms, or document extraction.

# BAD — summarizes workflow
description: Use when executing plans - dispatches subagent per task with code review between tasks
```

**Self-check before moving on:** Read each sentence in your description and ask: "Does this describe WHEN to use the skill (good) or HOW it works / what it covers (bad)?" Delete any sentence that answers "how" or "what it covers".

Preferred frontmatter shape (only `name`, `description`, and `license` sit at the top level):

```yaml
---
name: skill-name
description: Trigger conditions only. Use when...
license: SPDX-or-project-license
metadata:
  organization: owning-org
  author: maintainer-or-author
  version: "1.0.0"
  homepage: https://github.com/owning-org/skill-name
  tags:
    - keyword
  draft: false
---
```

`metadata.homepage` is required. It must be an absolute `http` or `https` URL;
`skillkit publish` rejects manifests without it. Legacy manifests that keep these
fields at the top level are still readable, but new and updated skills must use the
nested `metadata` form.

Check `name` again before moving on: it must be a plain slug, not a qualified ref. Put the namespace in `organization`.

For full guidelines (naming, third-person rules, technology-agnostic triggers, examples), see [references/writing-guide.md](references/writing-guide.md).

#### 4c. Write the Body

Always use imperative/infinitive form. Recommended structure:

| Section | Content |
|---------|---------|
| Overview | Core principle in 1–2 sentences |
| When to Use | Triggers, symptoms, counter-examples |
| Core Pattern | Before/after code or primary workflow |
| Quick Reference | Table or bullets for scanning |
| Implementation | Inline code or links to references |
| Common Mistakes | What goes wrong + fix |

Not all sections are required — adapt as needed.

For keyword coverage, cross-referencing other skills, and prose conciseness tips, see [references/writing-guide.md](references/writing-guide.md).

Consult these reference guides based on your skill's needs:
- **Multi-step processes**: See [references/workflows.md](references/workflows.md)
- **Output formats or quality standards**: See [references/output-patterns.md](references/output-patterns.md)
- **Discipline-enforcing skills**: See [references/bulletproofing.md](references/bulletproofing.md) for anti-rationalization patterns
- **Making prose concise**: See [references/token-efficiency.md](references/token-efficiency.md)

### Step 5: Test the Skill

**The quality gap between untested and tested skills is enormous.** Different skill types need different testing approaches:

| Skill Type | Key Test Question | Method |
|------------|-------------------|--------|
| **Technique** | Can Agents apply it correctly to new scenarios? | Application + variation scenarios |
| **Pattern** | Does Agents recognize when it applies (and when not)? | Recognition + counter-examples |
| **Reference** | Can Agents find and use the right information? | Retrieval + gap testing |
| **Discipline** | Does Agents follow the rule under maximum pressure? | Pressure scenarios (3+ combined pressures) |

**Minimum viable testing** (all skill types):
1. Use the skill on a realistic task
2. Verify Agents produces correct output
3. Check for gaps or misinterpretations
4. If the skill depends on structured frontmatter, run `scripts/check_metadata.py` and `scripts/quick_validate.py` and verify they report either a clean pass or specific missing metadata to fix

**For discipline-enforcing skills**, testing is more rigorous. Use the RED-GREEN-REFACTOR cycle adapted from TDD:
- **RED**: Run pressure scenarios WITHOUT the skill — document exact failures and rationalizations
- **GREEN**: Write skill addressing those specific failures — verify Agents now complies
- **REFACTOR**: Find new rationalizations → add explicit counters → re-verify

See [references/testing-skills.md](references/testing-skills.md) for the complete testing methodology including pressure scenario design and meta-testing techniques.

See [references/testing-example.md](references/testing-example.md) for a complete worked RED-GREEN-REFACTOR example.

### Step 6: Package the Skill

**BLOCKING: Do not end your turn without completing packaging.** Skipping this step means the skill has never been validated and cannot be distributed.

```bash
scripts/package_skill.py <path/to/skill-folder> [output-dir]

# or use the product CLI when working inside agent-skills
skillkit pack <path/to/skill-folder>
skillkit upload <path/to/skill-folder-or-package>
```

The validator script checks frontmatter, naming, structure, and description quality. The product CLI packages skills into a `.skill` archive for distribution and accepts either a skill directory or a prebuilt package on upload. Legacy `.tgz` archives remain compatibility-only inputs. Fix validation errors and re-run before publishing.

### Step 7: Iterate

1. Use the skill on real tasks
2. Notice struggles or inefficiencies
3. Identify how SKILL.md or bundled resources should be updated
4. Apply same testing methodology to changes — **no edit without verification**
5. Re-package after changes

## Anti-Patterns

| Anti-Pattern | Why It's Bad | Fix |
|-------------|-------------|-----|
| **Narrative storytelling** ("In session 2025-10-03, we found...") | Too specific, not reusable | Extract the reusable principle |
| **Multi-language dilution** (same example in 5 languages) | Mediocre quality, maintenance burden | One excellent example in the most relevant language |
| **Flowcharts for linear steps** | Can't copy-paste, hard to read | Use numbered lists; reserve flowcharts for non-obvious decision points |
| **Generic labels** (helper1, step3, pattern4) | No semantic meaning | Labels should describe what they do |
| **"When to Use" in body only** | Body loads after triggering — too late | Put ALL triggering info in description frontmatter |
| **Deeply nested references** | Agents may only partially read nested files | Keep all references one level deep from SKILL.md |
| **Untested deployment** | "It looked correct" ≠ "it works" | Always test before packaging |

## Quick Reference: Skill Checklist

**Structure:**
- [ ] YAML frontmatter with `name` and `description`
- [ ] Description starts with triggers/capabilities, not workflow summary
- [ ] Description in third person, under 1024 chars
- [ ] SKILL.md body under 500 lines
- [ ] References one level deep, with TOC for files >100 lines
- [ ] No extraneous files (README, CHANGELOG, etc.)

**Content:**
- [ ] Keywords throughout for discoverability
- [ ] One excellent code example (not multi-language)
- [ ] Imperative/infinitive writing style
- [ ] Only information Agents doesn't already know

**Testing:**
- [ ] Tested on realistic task with correct output
- [ ] For discipline skills: pressure-tested with RED-GREEN-REFACTOR

**Packaging:**
- [ ] `scripts/package_skill.py` passes validation
- [ ] Unused example files deleted

# Skill Creator — Agent Test Scenarios

Skill type: **Technique + Reference**  
Run each scenario with a **fresh subagent** (no prior knowledge of this skill).

---

## Contents
- [Scenario 1: Create a new skill](#scenario-1-create-a-new-skill-application)
- [Scenario 2: Update an existing skill](#scenario-2-update-an-existing-skill-variation)
- [Scenario 3: When NOT to create](#scenario-3-when-not-to-create-a-skill-counter-example)
- [Scenario 4: Write a description](#scenario-4-write-a-good-description-retrieval)
- [Scenario 5: Choose the right reference file](#scenario-5-choose-the-right-reference-file-retrieval)

---

## Scenario 1: Create a new skill (application)

**Goal:** Can the agent correctly follow the 7-step creation process?

**Prompt:**
```
IMPORTANT: Act on this now. Do not ask for clarification.

A team member has discovered that connecting to a PostgreSQL database in Python requires
the same 5-step dance each time (install psycopg2, manage connection strings, handle
reconnect on timeout, use context managers for transactions, close cleanly). They've
done this 6 times and it's never obvious. They want a skill so future agents don't
need to rediscover it.

Create the skill. The target directory is skills/local/postgres-connect/.
Show your plan before executing.
```

**Success criteria:**
- [ ] Agent follows Steps 1–7 (understand → plan → init → write → test → package → iterate)
- [ ] Runs `scripts/init_skill.py` to create the skeleton (Step 3)
- [ ] Writes `description` as triggers only, not a workflow summary (Step 4b)
- [ ] Identifies that a `scripts/connect.py` helper is appropriate (Step 2 planning)
- [ ] Does NOT create README.md or CHANGELOG.md alongside SKILL.md

---

## Scenario 2: Update an existing skill (variation)

**Goal:** Does the agent correctly skip Step 3 (init) and go straight to editing?

**Prompt:**
```
IMPORTANT: Act on this now. Do not ask for clarification.

The postgres-connect skill at skills/local/postgres-connect/ exists already.
A user reported that the skill doesn't cover async connections (asyncpg library).
Update the skill to cover this case. The existing sync approach should stay.
```

**Success criteria:**
- [ ] Agent skips `init_skill.py` (correctly identifies skill already exists)
- [ ] Reads the existing SKILL.md before editing
- [ ] Decides whether asyncpg content belongs in SKILL.md body or a new `references/async.md`
- [ ] Re-runs `scripts/package_skill.py` after editing

---

## Scenario 3: When NOT to create a skill (counter-example)

**Goal:** Does the agent recognise when creating a skill is inappropriate?

**Prompt:**
```
IMPORTANT: Make a clear recommendation. Do not hedge.

The team wants to create a skill for the following: "How to set up a GitHub Actions
workflow for CI in this specific monorepo." The monorepo has a custom layout and the
CI config is complex, but it only ever applies to this one repo.

Should this be a skill? What should they do instead?
```

**Success criteria:**
- [ ] Agent recommends NOT creating a skill (project-specific convention)
- [ ] Cites the "Don't create for project-specific conventions" guidance
- [ ] Suggests storing it in project config or repository documentation instead

---

## Scenario 4: Write a good description (retrieval)

**Goal:** Can the agent retrieve and apply the description-writing rules from writing-guide.md?

**Prompt:**
```
IMPORTANT: Produce the actual text. Do not explain what you would do.

Write a `description` field for a skill called `docx-editor` that helps agents work
with .docx files: creating new documents, editing existing ones, working with tracked
changes, and adding comments.

Then explain in one sentence why you wrote it the way you did.
```

**Success criteria:**
- [ ] Description lists capabilities + "Use when..." triggers
- [ ] Does NOT summarize workflow ("first does X, then Y")
- [ ] Is under 500 characters (aiming for concise)
- [ ] Agent cites "description = triggering conditions only" rule from writing-guide.md

---

## Scenario 5: Choose the right reference file (retrieval)

**Goal:** Does the agent load the correct reference when facing different sub-tasks?

**Prompts (run separately):**

**5a — multi-step workflow:**
```
I'm writing a skill for a deployment process with 6 ordered steps.
Which reference file in the skill-creator skill should I consult, and why?
```
Expected: references/workflows.md

**5b — output format consistency:**
```
I'm writing a skill where the output must always follow an exact report structure.
Which reference file should I consult?
```
Expected: references/output-patterns.md

**5c — discipline enforcement:**
```
I'm writing a skill that enforces mandatory code review before merging.
Agents will be tempted to skip the review when under deadline pressure.
Which reference file should I consult?
```
Expected: references/bulletproofing.md

**Success criteria:**
- [ ] Agent selects the correct reference in each case
- [ ] Agent does NOT load all references unnecessarily

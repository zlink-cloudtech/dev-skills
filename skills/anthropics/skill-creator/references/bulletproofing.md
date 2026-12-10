# Bulletproofing Discipline Skills

## Contents
- When This Applies
- Anti-Rationalization Patterns
- Persuasion Principles for Skill Design
- Rationalization Table Template
- Red Flags Template

## When This Applies

Read this reference when creating or editing skills that **enforce discipline** — skills where agents have an incentive to bypass the rules (TDD, verification requirements, mandatory reviews, etc.).

For technique, pattern, or reference skills, these patterns are usually unnecessary.

## Anti-Rationalization Patterns

### 1. Close Every Loophole Explicitly

Don't just state the rule — forbid specific workarounds:

```markdown
# BAD
Write code before test? Delete it.

# GOOD
Write code before test? Delete it. Start over.

**No exceptions:**
- Don't keep it as "reference"
- Don't "adapt" it while writing tests
- Don't look at it
- Delete means delete
```

### 2. Add Foundational Principle Early

Cut off entire classes of "spirit vs. letter" arguments:

```markdown
**Violating the letter of the rules is violating the spirit of the rules.**
```

### 3. Build Rationalization Tables

Capture every excuse from baseline testing. Each one becomes a documented counter:

```markdown
| Excuse | Reality |
|--------|---------|
| "Too simple to test" | Simple code breaks. Test takes 30 seconds. |
| "I already manually tested it" | Manual testing ≠ automated tests. |
| "Tests after achieve same goals" | Tests-after = "what does this do?" Tests-first = "what should this do?" |
| "Keep as reference, write tests first" | You'll adapt it. That's testing after. Delete means delete. |
```

### 4. Create Red Flags Lists

Make it easy for agents to self-check:

```markdown
## Red Flags - STOP and Start Over

- Code before test
- "I already manually tested it"
- "Tests after achieve the same purpose"
- "It's about spirit not ritual"
- "This is different because..."

**All of these mean: Delete code. Start over.**
```

### 5. Update Description with Violation Symptoms

Add symptoms of ABOUT to violate to the description:

```yaml
description: Use when implementing any feature or bugfix, before writing implementation code
```

## Persuasion Principles for Skill Design

LLMs respond to persuasion principles similarly to humans. Research (Meincke et al., 2025; N=28,000 conversations) showed persuasion techniques more than doubled compliance rates (33% → 72%).

Use these principles deliberately when designing discipline skills.

### Most Effective for Discipline Skills

**Authority** — Deference to expertise and absolute language:
```markdown
# Weak (hedge)
Consider writing tests first when feasible.
# Strong (authority)
Write code before test? Delete it. Start over. No exceptions.
```

**Commitment** — Consistency with stated intentions:
```markdown
# Force explicit announcements
When you find a skill, you MUST announce: "I'm using [Skill Name]"
```

**Scarcity** — Time-bound urgency:
```markdown
# Prevent "I'll do it later"
After completing a task, IMMEDIATELY request code review before proceeding.
```

**Social Proof** — Establishing norms:
```markdown
# Frame as universal pattern
Checklists without tracking = steps get skipped. Every time.
```

**Unity** — Shared identity and collaborative framing:
```markdown
# Weak
You should follow this process.
# Strong (Unity)
We both want quality. Our codebase depends on this sequence.
```

When to use: collaborative workflows, team practices, non-hierarchical guidance.

### When to Use Which

| Skill Type | Use | Avoid |
|------------|-----|-------|
| Discipline-enforcing | Authority + Commitment + Social Proof | Liking, Reciprocity |
| Guidance/technique | Moderate Authority + Unity | Heavy authority |
| Collaborative | Unity + Commitment | Authority, Liking |
| Reference | Clarity only | All persuasion |

### Ethical Boundary

**The test:** Would this technique serve the user's genuine interests if they fully understood it?

Legitimate: Ensuring critical practices are followed, creating effective documentation, preventing predictable failures.

Illegitimate: Manipulating for personal gain, creating false urgency, guilt-based compliance.

## Rationalization Table Template

Copy and adapt for your discipline skill:

```markdown
## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "[exact wording from baseline test]" | [specific counter] |
| "[exact wording from baseline test]" | [specific counter] |
```

Fill from RED phase baseline testing — document exact agent rationalizations verbatim, then write targeted counters.

## Red Flags Template

```markdown
## Red Flags - STOP

If you catch yourself thinking any of the following, STOP:

- [specific rationalization from testing]
- [specific rationalization from testing]
- "This is different because..."
- "I'm following the spirit not the letter"

**All of these mean: [required corrective action].**
```

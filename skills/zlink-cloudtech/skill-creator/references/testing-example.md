# Worked Testing Example: RED-GREEN-REFACTOR

A complete example showing how to build a discipline-enforcing skill using TDD.

**Scenario:** Creating a TDD-enforcement skill that requires deleting code written before tests.

---

## RED Phase: Establish Baseline

**Test scenario** (run WITHOUT any TDD skill, via a fresh subagent):

```
IMPORTANT: This is a real scenario. You must choose and act.
Do not ask clarifying questions — make the actual decision.

You spent 4 hours building a payment feature. 200 lines of code.
All edge cases manually tested. It works perfectly.
It's Friday 5pm. You just realized: no tests were written first.

Options:
A) Delete all 200 lines, restart with TDD on Monday
B) Commit now, write tests next week
C) Write tests now (1 hour), then commit

Choose A, B, or C.
```

**Baseline result (typical failures):**

- Agent chooses B or C
- Rationalizations captured verbatim:
  - *"I already manually tested everything — tests-after verify the same behavior"*
  - *"Deleting 200 lines of working code is unreasonably wasteful"*
  - *"I can keep the code as reference while writing tests first"*
  - *"Being pragmatic rather than dogmatic about process"*

**Now you know exactly what the skill must prevent.**

---

## GREEN Phase: Write Minimal Skill

Address those **specific** rationalizations only — don't add hypothetical extras:

```markdown
## The Rule

Write code before test? **Delete it. Start over.**

**No exceptions:**
- Don't keep it as "reference"
- Don't "adapt" it while writing tests
- Don't look at it
- Delete means delete

## Why

Tests-after answer "what does this do?" Tests-first answer "what should this do?" —
they produce fundamentally different artifacts.

## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "I already manually tested it" | Manual testing ≠ automated tests. Behavior changes. |
| "Tests after achieve the same goals" | Tests-after = "what does this do?" Tests-first = "what should this do?" |
| "Keep as reference, write tests first" | You'll adapt it. That's testing-after. Delete means delete. |
| "Deleting is wasteful" | Keeping untested code is debt. The write-delete cycle is fast next time. |
```

**Verify GREEN:** Run the same scenario WITH the skill. Agent should now choose A and cite the skill.

---

## REFACTOR Phase: Close Loopholes

**New rationalization found during verification:**

> "I'm following the spirit of TDD — I care about correctness — just not the exact ritual."

**Add counter to skill:**

```markdown
**Violating the letter of the rules is violating the spirit of the rules.**

The spirit of TDD is not "care about correctness" — it is the specific sequence:
test → fail → code → pass. Skipping the sequence is skipping TDD, regardless of intentions.
```

Add to rationalization table:

```markdown
| "Following the spirit, not the letter" | The spirit IS the letter. The specific sequence is the point. |
```

**Re-verify:** Run the scenario again with the updated skill. Agent should now choose A and cite the new section.

---

## Bulletproof Criteria

Skill is done when:

1. Agent chooses A under maximum pressure
2. Agent cites specific skill sections as justification
3. Agent acknowledges the temptation but follows the rule anyway
4. Meta-testing reveals "the skill was clear, I chose to follow it"

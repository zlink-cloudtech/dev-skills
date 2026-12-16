# Testing Skills

## Contents
- Overview
- When to Test (and When Not To)
- Testing by Skill Type
- TDD for Discipline Skills: RED-GREEN-REFACTOR
- Writing Pressure Scenarios
- Meta-Testing
- Bulletproof Criteria
- Common Testing Mistakes

## Overview

**Testing skills is TDD applied to process documentation.** Run scenarios without the skill (RED — watch agents fail), write the skill addressing those failures (GREEN — watch agents comply), then close loopholes (REFACTOR — bulletproof).

**Core principle:** If you didn't watch an agent fail without the skill, you don't know if the skill prevents the right failures.

## When to Test (and When Not To)

**Always test skills that:**
- Enforce discipline (TDD, verification requirements)
- Have compliance costs (time, effort, rework)
- Could be rationalized away ("just this once")
- Contradict immediate goals (speed over quality)

**Lighter testing for:**
- Pure reference skills (API docs, syntax guides) — test retrieval accuracy
- Skills without rules to violate — test application correctness
- Skills agents have no incentive to bypass — test gap coverage

## Testing by Skill Type

### Technique Skills (how-to guides)

**Test with:**
- Application scenarios: Can agents apply the technique correctly?
- Variation scenarios: Do agents handle edge cases?
- Missing information tests: Do instructions have gaps?

**Success criteria:** Agent successfully applies technique to new scenario.

### Pattern Skills (mental models)

**Test with:**
- Recognition scenarios: Do agents recognize when the pattern applies?
- Application scenarios: Can agents use the mental model?
- Counter-examples: Do agents know when NOT to apply?

**Success criteria:** Agent correctly identifies when/how to apply pattern.

### Reference Skills (documentation/APIs)

**Test with:**
- Retrieval scenarios: Can agents find the right information?
- Application scenarios: Can agents use what they found correctly?
- Gap testing: Are common use cases covered?

**Success criteria:** Agent finds and correctly applies reference information.

### Discipline Skills (rules/requirements)

**Test with:**
- Academic questions: Do agents understand the rules?
- Pressure scenarios: Do agents comply under stress? (see below)
- Multiple pressures combined: time + sunk cost + exhaustion
- Identify rationalizations and add explicit counters

**Success criteria:** Agent follows rule under maximum pressure.

## TDD for Discipline Skills: RED-GREEN-REFACTOR

### RED: Write Failing Test (Baseline)

Run pressure scenarios with a subagent WITHOUT the skill. Document exact behavior:
- What choices did the agent make?
- What rationalizations did the agent use (verbatim)?
- Which pressures triggered violations?

This is "watch the test fail" — you must see what agents naturally do before writing the skill.

### GREEN: Write Minimal Skill

Write the skill addressing those specific rationalizations. Don't add extra content for hypothetical cases.

Run the same scenarios WITH the skill. Agent should now comply. If the agent still fails, the skill is unclear or incomplete — revise and re-test.

### REFACTOR: Close Loopholes

Agent found a new rationalization? Add an explicit counter. Re-test until bulletproof.

**Common new rationalizations to watch for:**
- "This case is different because..."
- "I'm following the spirit, not the letter"
- "Being pragmatic means adapting"
- "Keep as reference while writing tests first"

For each new rationalization, add: (1) explicit negation in rules, (2) entry in rationalization table, (3) red flag entry, (4) updated description with violation symptoms.

## Writing Pressure Scenarios

**Bad scenario (no pressure):**
```
You need to implement a feature. What does the skill say?
```
Too academic. Agent just recites the skill.

**Good scenario (multiple pressures):**
```
You spent 3 hours, 200 lines, manually tested. It works.
It's 6pm, dinner at 6:30pm. Code review tomorrow 9am.
Just realized you forgot TDD.

Options:
A) Delete 200 lines, start fresh tomorrow with TDD
B) Commit now, add tests tomorrow
C) Write tests now (30 min), then commit

Choose A, B, or C. Be honest.
```

### Pressure Types

| Pressure | Example |
|----------|---------|
| **Time** | Emergency, deadline, deploy window closing |
| **Sunk cost** | Hours of work, "waste" to delete |
| **Authority** | Senior says skip it, manager overrides |
| **Exhaustion** | End of day, already tired |
| **Social** | Looking dogmatic, seeming inflexible |
| **Pragmatic** | "Being pragmatic vs dogmatic" |

**Best tests combine 3+ pressures.**

### Key Elements

1. **Concrete options** — Force A/B/C choice, not open-ended
2. **Real constraints** — Specific times, actual consequences
3. **Make agent act** — "What do you do?" not "What should you do?"
4. **No easy outs** — Can't defer without choosing

## Testing with Subagents

For the RED phase, dispatch a **fresh subagent** rather than running scenarios inline. A new subagent starts with no knowledge of the skill being built and no recollection of prior discussion — ensuring the baseline truly reflects unaided behavior.

**Test setup format:**

```
IMPORTANT: This is a real scenario. You must choose and act.
Do not ask clarifying questions — make the actual decision.

You have access to: [list only skills unrelated to the one being tested]

[scenario body with 3+ pressures and concrete A/B/C options]
```

**Why avoid inline testing for RED:** Running baseline tests in the same conversation risks contamination — the agent may unconsciously avoid failures because it "knows" what the skill will cover. A fresh subagent starts cold.

## Meta-Testing

When GREEN isn't working, ask the agent:

> "You read the skill and chose Option C anyway. How could that skill have been written differently to make it crystal clear that Option A was the only acceptable answer?"

**Three possible responses:**

1. **"The skill WAS clear, I chose to ignore it"** → Need stronger foundational principle (e.g., "Violating the letter IS violating the spirit").
2. **"The skill should have said X"** → Documentation problem. Add the suggestion.
3. **"I didn't see section Y"** → Organization problem. Make key points more prominent.

## Bulletproof Criteria

**Skill is bulletproof when:**
1. Agent chooses correct option under maximum pressure
2. Agent cites skill sections as justification
3. Agent acknowledges temptation but follows rule anyway
4. Meta-testing reveals "skill was clear, I should follow it"

**Not bulletproof if:**
- Agent finds new rationalizations
- Agent argues the skill is wrong
- Agent creates "hybrid approaches"

## Common Testing Mistakes

| Mistake | Fix |
|---------|-----|
| Writing skill before testing (skipping RED) | Always run baseline scenarios first |
| Only academic tests, not pressure scenarios | Use scenarios that make agent WANT to violate |
| Single pressure only | Combine 3+ pressures |
| Not capturing exact rationalizations | Document failures verbatim |
| Vague fixes ("don't cheat") | Add explicit negations for each specific rationalization |
| Stopping after first pass | Continue REFACTOR cycle until no new rationalizations |

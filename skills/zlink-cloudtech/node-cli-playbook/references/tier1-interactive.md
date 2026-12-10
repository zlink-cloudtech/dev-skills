# Interactive UX

## Contents

- [Dependencies](#dependencies)
- [Prompt Types](#prompt-types)
- [ASCII Header](#ascii-header)
- [State Machine for Multi-Step Wizards](#state-machine-for-multi-step-wizards)

## Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| @inquirer/prompts | ^7.5 | Interactive select/checkbox/confirm (ESM) |
| figlet | ^1.7 | ASCII art headers |
| chalk | ^5.3 | Terminal colors (ESM-only) |

## Prompt Types

### Single Select

```typescript
import { select } from "@inquirer/prompts";

const agent = await select<AgentName>({
  message: "Select target agent:",
  choices: agents.map((name) => ({ name, value: name })),
});
```

### Multi-Select with Validation

```typescript
import { checkbox } from "@inquirer/prompts";

const skills = await checkbox<string>({
  message: "Select skills (space=toggle, enter=confirm):",
  choices,
  validate: (items) =>
    items.length === 0 ? "Please select at least one" : true,
});
```

### Confirmation

```typescript
import { confirm } from "@inquirer/prompts";
const proceed = await confirm({ message: "Proceed with installation?" });
if (!proceed) return;
```

## ASCII Header

```typescript
import figlet from "figlet";
import chalk from "chalk";

export function renderHeader(name: string, version: string): string {
  const ascii = figlet.textSync(name, { font: "Standard" });
  return `${chalk.cyan(ascii)}\n${chalk.dim(`v${version}`)}\n`;
}
```

## State Machine for Multi-Step Wizards

Complex multi-step flows (e.g., download wizard) use an **explicit state machine** to prevent
step-skipping and ensure only valid transitions:

```typescript
export type SessionStep =
  | "agent-select"
  | "install-type-select"
  | "skill-select"
  | "review"
  | "confirm"
  | "installing"
  | "completed"
  | "cancelled"
  | "failed";

const VALID_TRANSITIONS: Record<SessionStep, SessionStep[]> = {
  "agent-select":        ["install-type-select"],
  "install-type-select": ["skill-select"],
  "skill-select":        ["review"],
  "review":              ["confirm"],
  "confirm":             ["installing", "cancelled"],
  "installing":          ["completed", "failed"],
  "completed": [],
  "cancelled": [],
  "failed": [],
};

export function transitionTo(session: Session, next: SessionStep): Session {
  const allowed = VALID_TRANSITIONS[session.step];
  if (!allowed.includes(next)) {
    throw new Error(`Invalid transition: "${session.step}" → "${next}"`);
  }
  return { ...session, step: next };
}
```

### When to use a state machine

- 3+ sequential steps with distinct data gathering
- Steps that can branch (cancel, skip, retry)
- Flows where order matters and skipping is dangerous

### When a simple sequence suffices

- 2 steps or fewer
- Linear flow with no branching
- Just prompt → action → done

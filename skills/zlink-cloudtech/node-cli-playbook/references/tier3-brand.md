# Brand System

## Contents

- [When to Use](#when-to-use)
- [Core Concepts](#core-concepts)
- [Configuration Files](#configuration-files)
- [Commands](#commands)
- [How It Works](#how-it-works)
- [Key Decisions](#key-decisions)
- [Script Implementation (TypeScript)](#script-implementation-typescript)

## When to Use

Open-source / white-label projects that need "re-skinning" — same codebase published
under different org names, package names, and image URLs.

## Core Concepts

| Concept | Description |
|---------|-------------|
| **Profile** | A set of brand variables (e.g. `my-org`, `test-org`) |
| **Field** | Replaceable identifier (`org_name`, `npm_scope`, `docker_image`, …) |
| **Inventory** | Field → file mapping manifest |
| **Symlink** | Profile-specific file variants (`README.md → README.{profile}.md`) |

## Configuration Files

### brand.config.yaml

```yaml
active: my-brand
profiles:
  my-brand:
    org_name: my-org
    npm_scope: "@my-org"
    npm_cli_package: "@my-org/mytool"
    repo_url: https://github.com/my-org/my-cli
    docker_image: ghcr.io/my-org/my-registry
  test-brand:
    org_name: test-org
    npm_scope: "@test-org"
    npm_cli_package: "@test-org/mytool"
    repo_url: https://github.com/test-org/my-cli
    docker_image: ghcr.io/test-org/my-registry
```

### brand-inventory.yaml

```yaml
version: 1
fields:
  - field: org_name
    files:
      - package.json
      - cli/package.json
      - .github/workflows/*.yml
      - AGENTS.md
  - field: npm_scope
    files:
      - cli/package.json
      - backend/package.json
    pattern: '"@[^"]+/'  # optional regex for matching
symlinks:
  - source: "README.md"
    target: "README.{profile}.md"
```

## Commands

```bash
pnpm brand:active <profile>   # switch + apply
pnpm brand:apply               # re-apply current profile
pnpm brand:preview             # dry-run (show changes without writing)
pnpm brand:check               # CI validation (all profiles valid)
```

## How It Works

1. Load both config files
2. For each field: collect "old values" (other profiles' same-named field values) → replace with current profile value
3. Process symlinks: expand `{profile}` → create relative symlink
4. CI: `brand:check` verifies all profiles are valid

## Key Decisions

| Decision | Reason |
|----------|--------|
| Replacement-based (not template engine) | No template engine needed; find-replace on real files |
| Relative symlinks | Still valid after repo moves |
| Optional fields skipped | Empty values → no replacement, avoids accidental deletion |
| Dry-run first | Preview changes, reduce risk |

## Script Implementation (TypeScript)

```typescript
// scripts/brand-apply.ts
import { loadConfig, loadInventory } from "./lib/brand-config.js";

const config = loadConfig("brand.config.yaml");
const inventory = loadInventory("brand-inventory.yaml");
const profile = config.profiles[config.active];

for (const fieldDef of inventory.fields) {
  const newValue = profile[fieldDef.field];
  if (!newValue) continue; // skip optional empty fields

  // Collect old values from other profiles
  const oldValues = Object.entries(config.profiles)
    .filter(([name]) => name !== config.active)
    .map(([, p]) => p[fieldDef.field])
    .filter(Boolean);

  for (const file of expandGlobs(fieldDef.files)) {
    let content = readFileSync(file, "utf-8");
    for (const oldVal of oldValues) {
      content = content.replaceAll(oldVal, newValue);
    }
    writeFileSync(file, content);
  }
}

// Process symlinks
for (const link of inventory.symlinks ?? []) {
  const target = link.target.replace("{profile}", config.active);
  if (existsSync(target)) {
    symlinkSync(relative(dirname(link.source), target), link.source);
  }
}
```

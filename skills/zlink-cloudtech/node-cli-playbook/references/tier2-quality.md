# Code Quality — Lint Suite + Git Hooks

## Four-Tool Lint Stack

| Tool | Script | Purpose |
|------|--------|---------|
| TypeScript `tsc --noEmit` | `pnpm lint` | Type checking |
| ESLint (flat config) | `pnpm lint:eslint` | Code quality |
| Prettier | `pnpm lint:prettier` | Format consistency |
| markdownlint-cli2 | `pnpm lint:md` | Markdown standards |

## ESLint Flat Config

```javascript
// eslint.config.mjs
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/*.js", "**/*.mjs", "**/*.cjs"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
);
```

## Prettier

```json
{
  "singleQuote": false,
  "semi": true,
  "trailingComma": "all",
  "printWidth": 100,
  "endOfLine": "lf"
}
```

## Git Hooks

### pre-commit.sh

```bash
#!/usr/bin/env bash
set -euo pipefail
pnpm lint            # TypeScript type-check
pnpm lint:eslint     # ESLint
pnpm lint:prettier   # Prettier format
pnpm lint:md         # Markdown
bash scripts/check-versions.sh  # version consistency
```

### pre-push.sh

```bash
#!/usr/bin/env bash
set -euo pipefail
pnpm build
pnpm test
```

### setup-hooks.sh

```bash
#!/usr/bin/env bash
set -euo pipefail
HOOKS_DIR="$(git rev-parse --show-toplevel)/.git/hooks"
cp scripts/pre-commit.sh "$HOOKS_DIR/pre-commit"
cp scripts/pre-push.sh "$HOOKS_DIR/pre-push"
chmod +x "$HOOKS_DIR/pre-commit" "$HOOKS_DIR/pre-push"
```

## Sync Rule

> **IMPORTANT — Lint sync rule:** `scripts/pre-commit.sh` runs **all** lint scripts
> defined in the root `package.json`. Whenever a lint script is **added or removed**
> from `package.json` (i.e. any script matching the `lint:*` pattern), the
> `pre-commit.sh` file **must be updated in the same commit** to add or remove the
> corresponding step.
>
> | `package.json` script | `pre-commit.sh` step |
> |-----------------------|----------------------|
> | `pnpm lint` | TypeScript type-check (`tsc --noEmit`) |
> | `pnpm lint:eslint` | ESLint code quality check |
> | `pnpm lint:prettier` | Prettier format check |
> | `pnpm lint:md` | Markdown lint (`markdownlint-cli2`) |

Copy this block verbatim into `## Sync Rules` in your `AGENTS.md` / `CLAUDE.md`.
Auto-injected by `scripts/scaffold.sh`.

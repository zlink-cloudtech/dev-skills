# ESM + TypeScript Foundation

## Contents

- [Core Decisions](#core-decisions)
- [ESM Pitfalls & Solutions](#esm-pitfalls--solutions)
- [tsconfig.base.json](#tsconfigbasejson)

## Core Decisions

| Item | Choice | Reason |
|------|--------|--------|
| Module system | Pure ESM (`"type": "module"`) | chalk v5, @inquirer/prompts require ESM |
| TypeScript | ^5.x, strict mode | Type safety + IDE support |
| Node.js | ≥20.0.0 | Native fetch, stable ESM, `import.meta` |
| Module resolution | `"module": "NodeNext"` + `"moduleResolution": "NodeNext"` | Forces `.js` suffix, matches Node ESM behavior |

## ESM Pitfalls & Solutions

### 1. Imports MUST use `.js` extension

TypeScript source writes `.js` — compiler maps correctly:

```typescript
// ✅ Correct
import { parseRef } from "../types/index.js";
import { readConfig } from "../lib/config-file.js";

// ❌ ERR_MODULE_NOT_FOUND
import { parseRef } from "../types/index";
```

### 2. No `__dirname` / `__filename`

```typescript
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
```

### 3. bin entry — dynamic import bridge

```javascript
#!/usr/bin/env node
// bin/mytool.js — CJS-compatible shebang wrapper
import("../dist/index.js");
```

Node executes the shebang script directly, delegating to the pure ESM `dist/index.js`.

### 4. postinstall stays CJS

npm lifecycle scripts execute outside the ESM module system. The postinstall script
**must remain pure CJS** (`require()`) for maximum compatibility across npm clients and
CI environments. Never use `import` or `await` at the top level in this file:

```javascript
// cli/scripts/postinstall.js — pure CJS, no TypeScript
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

function applyDefaults(configPath, defaultConfigPath) {
  if (fs.existsSync(configPath)) return; // idempotent
  try {
    fs.writeFileSync(configPath, fs.readFileSync(defaultConfigPath, "utf8"), { mode: 0o600 });
  } catch (err) {
    console.warn("[mytool] postinstall:", err.message); // silent failure
  }
}

try {
  applyDefaults(path.join(os.homedir(), ".mytoolrc.json"),
                path.resolve(__dirname, "..", "mytoolrc.default.json"));
} catch (err) {
  console.warn("[mytool] postinstall:", err.message);
}
```

### 5. Type-only imports

Use `import type` for all type-only imports to avoid runtime side effects:

```typescript
import type { Command } from "commander";
import type { CliConfig } from "../lib/config-file.js";
```

## tsconfig.base.json

Shared root config — all sub-packages extend it:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  }
}
```

Sub-package override (add `outDir` + `rootDir`):

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src/**/*"]
}
```

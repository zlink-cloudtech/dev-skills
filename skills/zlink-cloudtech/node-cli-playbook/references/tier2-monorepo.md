# Monorepo Structure & Package Management

## pnpm Workspace

```yaml
# pnpm-workspace.yaml
packages:
  - cli
  - backend    # optional
  - tests      # optional
```

## Package Roles

| Package | Publish target | `private` |
|---------|---------------|-----------|
| Root | Not published (orchestrator) | `true` |
| `cli/` | npm (GitHub Packages) | `false` |
| `backend/` | Docker image | `true` |
| `tests/` | Not published | `true` |

## Design Principles

| Principle | Detail |
|-----------|--------|
| **commands/ vs lib/** | `commands/` depends on Commander; `lib/` = pure functions, independently testable |
| **types/ centralized** | Type definitions + parsers in `types/`, avoids circular deps |
| **tests as separate package** | Tests don't mix into cli/backend source |
| **scripts/ automation** | Shell (version/release) + TypeScript (brand) scripts separated |

## Root Scripts (delegation)

```json
{
  "scripts": {
    "build": "pnpm --filter=<backend> build && pnpm --filter=<cli> build",
    "test": "pnpm --filter=<tests> test",
    "lint": "pnpm -r lint",
    "clean": "pnpm -r clean"
  }
}
```

## CLI Publish Config

```json
{
  "name": "@myorg/mytool",
  "bin": { "mytool": "./bin/mytool.js" },
  "files": ["bin", "dist", "scripts", "mytoolrc.default.json", "README.md"],
  "publishConfig": { "registry": "https://npm.pkg.github.com" }
}
```

## Recommended Layout

```
my-cli-project/
├── pnpm-workspace.yaml
├── package.json           # root scripts
├── tsconfig.base.json     # shared TS config
├── VERSION                # single version source
├── AGENTS.md              # AI agent reference
├── cli/
│   ├── package.json       # bin + postinstall + publishConfig
│   ├── bin/mytool.js      # shebang → dynamic import
│   ├── scripts/postinstall.js
│   ├── mytoolrc.default.json
│   └── src/
│       ├── index.ts       # Commander root
│       ├── commands/      # one file per subcommand
│       ├── lib/           # shared utils (no Commander)
│       └── types/         # types + parsers
├── backend/               # optional
│   ├── Dockerfile
│   └── src/ (index.ts, app.ts, config.ts, routes/, middleware/, services/, types/)
├── tests/
│   ├── vitest.config.ts
│   ├── fixtures/
│   ├── helpers/
│   └── integration/
├── charts/                # Helm chart (optional)
├── scripts/               # version-*.sh, pre-commit.sh, brand-*.ts
├── eslint.config.mjs
├── .prettierrc.json
└── .github/workflows/     # ci.yml → release.yml → publish.yml
```

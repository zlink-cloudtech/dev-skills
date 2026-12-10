# Development Guide — {{NAME}}

**Last Updated**: {{DATE}}

---

## Prerequisites

- Node.js ≥ 20.0.0
- pnpm ≥ 9.0.0

## Common Commands

```bash
# Install all workspace dependencies
pnpm install

# Build all packages
pnpm build

# Run integration tests
pnpm test

# Type-check without emitting
pnpm lint

# Clean build artifacts
pnpm clean

# Run CLI from source
cd cli && npx tsx src/index.ts <command>
```

## Project Structure

```
{{NAME}}/
├── VERSION                # Single source of truth for version
├── package.json           # Root scripts (build, test, lint, clean)
├── cli/                   # CLI package
│   ├── bin/               # Shebang entry point
│   └── src/
│       ├── commands/      # One file per subcommand
│       ├── lib/           # Shared utils (no Commander deps)
│       └── types/         # Type definitions + parsers
├── tests/                 # Integration tests (Vitest)
├── scripts/               # Build & release scripts
└── docs/                  # Documentation
```

## Adding a New Command

1. Create `cli/src/commands/<name>.ts` with a `register<Name>(program)` export
2. Import and call `register<Name>(program)` in `cli/src/index.ts`
3. Add integration test in `tests/integration/<name>.test.ts`
4. Update `docs/quickstart.md` if it changes basic usage

## Testing

Tests live in `tests/integration/`. One test file per user story.

```bash
# Run all tests
pnpm test

# Run a specific test file
cd tests && npx vitest run integration/<name>.test.ts
```

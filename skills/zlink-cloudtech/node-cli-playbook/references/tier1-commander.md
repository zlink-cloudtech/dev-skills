# Commander.js Patterns

## Contents

- [Entry Point — Single Root Program](#entry-point--single-root-program)
- [Subcommand Registration](#subcommand-registration)
- [Nested Subcommands](#nested-subcommands)
- [Ref Parser](#ref-parser)
- [Local Ref Prefix](#local-ref-prefix)
- [Design Rules](#design-rules)

## Entry Point — Single Root Program

```typescript
// cli/src/index.ts
import { Command } from "commander";

const program = new Command();
program.name("mytool").description("My CLI tool").version("1.0.0");

registerFoo(program);
registerBar(program);
registerConfig(program);

program.parseAsync(process.argv).then(() => {
  // Post-parse hooks (e.g. update check)
  const sub = process.argv[2];
  if (sub === "config") return; // skip slow hooks on fast commands
  return checkForUpdates();
});
```

## Subcommand Registration

One file per subcommand. Export a `register<Name>(program)` function:

```typescript
// cli/src/commands/foo.ts
import type { Command } from "commander";

export function registerFoo(program: Command): void {
  program
    .command("foo <arg>")
    .description("Do something with arg")
    .option("--verbose", "Verbose output")
    .option("--output <path>", "Output directory")
    .action(async (arg: string, opts: { verbose?: boolean; output?: string }) => {
      // Implementation here
    });
}
```

## Nested Subcommands

For grouped commands like `config set-token`, `config set-registry`:

```typescript
export function registerConfig(program: Command): void {
  const config = program.command("config").description("Manage configuration");

  config
    .command("set-token <token>")
    .description("Save auth token")
    .action(async (token: string) => {
      writeConfig({ token });
      process.stdout.write("Token saved.\n");
    });

  config
    .command("set-registry <url>")
    .description("Set registry URL")
    .action(async (url: string) => {
      writeConfig({ registry: url });
      process.stdout.write(`Registry set to ${url}\n`);
    });

  config
    .command("show")
    .description("Display current config")
    .action(async () => {
      const cfg = readConfig();
      process.stdout.write(JSON.stringify(cfg, null, 2) + "\n");
    });
}
```

## Ref Parser

CLI accepts `author/name[@version]` format (like Docker image refs). Parse in `types/`:

```typescript
export interface Ref {
  author: string;
  name: string;
  version?: string;
}

export function parseRef(raw: string): Ref {
  const atIndex = raw.indexOf("@");
  const refPart = atIndex === -1 ? raw : raw.slice(0, atIndex);
  const version = atIndex === -1 ? undefined : raw.slice(atIndex + 1);

  const parts = refPart.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error(`Invalid ref: "${raw}". Expected: <author>/<name>[@version]`);
  }
  return { author: parts[0], name: parts[1], version };
}
```

## Local Ref Prefix

Support `local:name` prefix for project-local resources:

```typescript
export function isLocalRef(ref: string): boolean {
  return ref.startsWith("local:");
}

export function parseLocalName(ref: string): string {
  return ref.slice("local:".length);
}
```

## Design Rules

| Rule | Rationale |
|------|-----------|
| `commands/` depends on Commander | Command files import Commander types |
| `lib/` has NO Commander deps | Pure utility functions, independently testable |
| `types/` has no side effects | Type definitions + parsers only |
| Each command file is self-contained | Easy to add/remove commands |

# Testing Strategy — Vitest

## Contents

- [Configuration](#configuration)
- [Test File Pattern](#test-file-pattern)
- [Helper: useTempDir](#helper-usetempdir)
- [Helper: startMockServer](#helper-startmockserver)
- [stdout/stderr Capture Pattern](#stdoutstderr-capture-pattern)
- [Naming Convention](#naming-convention)

## Configuration

```typescript
// tests/vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,          // No need to import describe/it/expect
    environment: "node",
    testTimeout: 15_000,    // 15s for integration tests
    include: ["integration/**/*.test.ts"],
    pool: "forks",          // Process-level isolation
  },
});
```

## Test File Pattern

One test file per user story / feature:

```typescript
describe("mytool foo", () => {
  const { getPath } = useTempDir();

  it("creates output in target directory", async () => {
    const dir = getPath();
    await fooAction(dir, { verbose: false });
    expect(existsSync(join(dir, "output.txt"))).toBe(true);
  });

  it("prints result to stdout", async () => {
    let output = "";
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      output += String(chunk);
      return true;
    });

    await fooAction(getPath());
    expect(output).toMatch(/Success/);

    spy.mockRestore();
  });
});
```

## Helper: useTempDir

Auto-cleaned temp directory, fresh per test:

```typescript
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export function useTempDir(): { getPath: () => string } {
  const dirs: string[] = [];

  beforeEach(() => {
    dirs.push(mkdtempSync(join(tmpdir(), "mytool-test-")));
  });

  afterEach(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
    dirs.length = 0;
  });

  return { getPath: () => dirs[dirs.length - 1] };
}
```

## Helper: startMockServer

Random-port Express for integration tests:

```typescript
import express from "express";
import type { AddressInfo } from "node:net";

export async function startMockServer(): Promise<{
  url: string;
  app: express.Express;
  close: () => Promise<void>;
}> {
  const app = express();
  app.use(express.json());

  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        app,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
    server.on("error", reject);
  });
}
```

## stdout/stderr Capture Pattern

```typescript
let output = "";
const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
  output += String(chunk);
  return true;
});

// ... execute command ...

expect(output).toMatch(/expected pattern/);
spy.mockRestore();  // Always restore!
```

## Naming Convention

| Test file | Coverage |
|-----------|----------|
| `integration/download.test.ts` | Download + install flow |
| `integration/list.test.ts` | List with search filter |
| `integration/publish-command.test.ts` | Publish, auth, duplicate rejection |
| `integration/config.test.ts` | Config set/show, env override |
| `integration/sync.test.ts` | Batch install, partial failure |

# Error Handling & Graceful Exit

## Rule 1: Never `process.exit()`

```typescript
// ✅ Set exitCode and return — allows pending async to complete
process.stderr.write(`Error: ${(err as Error).message}\n`);
process.exitCode = 1;
return;

// ❌ Force exit — may lose data
process.exit(1);
```

## Rule 2: Handle Ctrl+C from @inquirer/prompts

`@inquirer/prompts` throws `ExitPromptError` on Ctrl+C. Catch it → silent exit (code 0):

```typescript
try {
  const answer = await select({ message: "Pick:", choices });
} catch (err) {
  if (err instanceof Error && err.name === "ExitPromptError") {
    return; // User cancelled — silent exit code 0
  }
  process.stderr.write(`Error: ${(err as Error).message}\n`);
  process.exitCode = 1;
}
```

## Rule 3: Batch Operations — Partial Failure

When a command processes multiple items, don't abort on single failure:

```typescript
const successes: string[] = [];
const failures: Array<{ ref: string; error: string }> = [];

for (const entry of entries) {
  try {
    await install(entry);
    successes.push(entry.ref);
  } catch (err) {
    process.stdout.write(`✗ ${entry.ref}: ${(err as Error).message}\n`);
    failures.push({ ref: entry.ref, error: (err as Error).message });
  }
}

process.stdout.write(`\nComplete: ${successes.length} ok, ${failures.length} failed\n`);
if (failures.length > 0) process.exitCode = 1;
```

## Rule 4: Two-Phase Concurrent Operations

When downloads can parallelize but metadata writes must serialize (avoid read-modify-write race):

```typescript
// Phase 1: Parallel download (Promise.allSettled never short-circuits)
const results = await Promise.allSettled(
  entries.map((e) => downloadAndExtract(e)),
);

// Phase 2: Serial metadata write
for (const [i, result] of results.entries()) {
  if (result.status === "fulfilled") {
    await setInstalledEntry(base, result.value.name, result.value.meta);
    outcomes.push({ ...result.value, success: true });
  } else {
    outcomes.push({
      ref: entries[i].ref,
      success: false,
      error: result.reason.message,
    });
  }
}
```

## Rule 5: Backend Graceful Shutdown

```typescript
process.on("SIGTERM", () => {
  server.close(() => process.exit(0)); // Drain existing connections first
});
```

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SCRIPT = path.join(REPO_ROOT, "scripts", "push-skills.js");

/** A scripted `skillkit publish` stand-in, so the tests never touch a registry. */
const FAKE_CLI_SOURCE = [
  "#!/usr/bin/env node",
  'const fs = require("node:fs");',
  "",
  "const logFile = process.env.FAKE_SKILLKIT_LOG;",
  'const mode = process.env.FAKE_SKILLKIT_MODE || "success";',
  'const delayMs = Number(process.env.FAKE_SKILLKIT_DELAY_MS || "0");',
  "",
  "const record = (event, extra = {}) => {",
  "  if (!logFile) return;",
  "  const line = JSON.stringify({ event, at: Date.now(), pid: process.pid, ...extra });",
  '  fs.appendFileSync(logFile, line + "\\n");',
  "};",
  "",
  'record("start");',
  "",
  "setTimeout(() => {",
  '  if (mode === "failure") {',
  '    record("end", { code: 3 });',
  '    process.stderr.write("registry unreachable\\n");',
  "    process.exitCode = 3;",
  "    return;",
  "  }",
  "",
  '  record("end", { code: 0 });',
  '  process.stdout.write("PUBLISHED " + process.argv.slice(2).join(" ") + "\\n");',
  "}, delayMs);",
  "",
].join("\n");

interface FakeCli {
  dir: string;
  logFile: string;
}

interface PublishRun {
  status: number | null;
  output: string;
}

const tempDirs: string[] = [];

/** Create a temporary directory that is removed when the suite finishes. */
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/** Write the stand-in CLI and return its directory plus its event log path. */
function createFakeCli(): FakeCli {
  const dir = makeTempDir("push-skills-cli-");
  const logFile = path.join(makeTempDir("push-skills-log-"), "events.ndjson");
  fs.writeFileSync(path.join(dir, "skillkit"), FAKE_CLI_SOURCE, { mode: 0o755 });
  return { dir, logFile };
}

/** Run the publisher with the stand-in CLI ahead of the real one on PATH. */
function runPush(args: string[], cli: FakeCli, env: Record<string, string> = {}): PublishRun {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${cli.dir}${path.delimiter}${process.env.PATH ?? ""}`,
      FAKE_SKILLKIT_LOG: cli.logFile,
      ...env,
    },
  });

  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

interface PublishEvent {
  event: "start" | "end";
  at: number;
  pid: number;
}

/** Read the stand-in CLI's recorded start/end events. */
function readEvents(cli: FakeCli): PublishEvent[] {
  if (!fs.existsSync(cli.logFile)) return [];

  return fs
    .readFileSync(cli.logFile, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as PublishEvent);
}

/** Replay the events to find the peak number of concurrently running publishes. */
function peakConcurrency(cli: FakeCli): number {
  const boundaries = readEvents(cli)
    .map((event) => ({ at: event.at, delta: event.event === "start" ? 1 : -1 }))
    // Ends sort before starts at the same millisecond, so the peak is never overcounted.
    .sort((a, b) => a.at - b.at || a.delta - b.delta);

  let current = 0;
  let peak = 0;
  for (const boundary of boundaries) {
    current += boundary.delta;
    peak = Math.max(peak, current);
  }

  return peak;
}

/** Number of child processes the run actually started. */
function startedPublishes(cli: FakeCli): number {
  return readEvents(cli).filter((event) => event.event === "start").length;
}

/** Number of skills the run discovered, taken from its own output. */
function discoveredSkills(output: string): number {
  const match = output.match(/Found (\d+) skill\(s\)/);
  expect(match).not.toBeNull();
  return Number(match?.[1]);
}

afterAll(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * Regression coverage for the batch publisher's process handling: it really spawns
 * `skillkit publish` once per skill, against a scripted stand-in CLI.
 */
describe.skipIf(process.platform === "win32")("push-skills publisher", () => {
  it("reports every skill as pushed when the CLI succeeds", () => {
    const cli = createFakeCli();
    const { status, output } = runPush(["--registry=http://127.0.0.1:9"], cli, {
      FAKE_SKILLKIT_DELAY_MS: "120",
    });

    expect(status).toBe(0);
    expect(output).not.toContain("cli.on is not a function");
    const total = discoveredSkills(output);
    expect(output).toContain(`Summary: ${total} pushed, 0 failed`);
    expect(startedPublishes(cli)).toBe(total);
  });

  it("surfaces the CLI stderr when publishing fails", () => {
    const cli = createFakeCli();
    const { status, output } = runPush(["--registry=http://127.0.0.1:9"], cli, {
      FAKE_SKILLKIT_MODE: "failure",
      FAKE_SKILLKIT_DELAY_MS: "60",
    });

    expect(status).toBe(0);
    expect(output).not.toContain("cli.on is not a function");
    expect(output).toContain("registry unreachable");
    const total = discoveredSkills(output);
    expect(output).toContain(`Summary: 0 pushed, ${total} failed`);
  });

  it("never runs more publishes than --parallel allows", () => {
    const cli = createFakeCli();
    const { status, output } = runPush(["--parallel=2", "--registry=http://127.0.0.1:9"], cli, {
      FAKE_SKILLKIT_DELAY_MS: "150",
    });

    expect(status).toBe(0);
    expect(output).toContain("Pushing with concurrency=2");
    const total = discoveredSkills(output);
    expect(output).toContain(`Summary: ${total} pushed, 0 failed`);
    expect(startedPublishes(cli)).toBe(total);
    expect(peakConcurrency(cli)).toBe(Math.min(2, total));
  });

  it("accepts a space-separated --parallel value", () => {
    const cli = createFakeCli();
    const { status, output } = runPush(["--parallel", "2", "--registry=http://127.0.0.1:9"], cli, {
      FAKE_SKILLKIT_DELAY_MS: "150",
    });

    expect(status).toBe(0);
    expect(output).toContain("Pushing with concurrency=2");
    expect(peakConcurrency(cli)).toBe(Math.min(2, discoveredSkills(output)));
  });

  it("falls back to sequential publishing for an invalid --parallel value", () => {
    const cli = createFakeCli();
    const { status, output } = runPush(["--parallel=abc", "--registry=http://127.0.0.1:9"], cli, {
      FAKE_SKILLKIT_DELAY_MS: "60",
    });

    expect(status).toBe(0);
    expect(output).toContain('Invalid --parallel value "abc"');
    expect(output).toContain("Pushing with concurrency=1");
    expect(peakConcurrency(cli)).toBe(1);
  });
});

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SCRIPT = path.join(REPO_ROOT, "scripts", "push-skills.js");
const REQUIRE = createRequire(import.meta.url);

/**
 * Locate the `node_modules` directory this repository actually resolves dependencies from.
 *
 * The checkout may be a worktree whose own `node_modules` is empty and inherited from the parent
 * checkout, so the directory is derived from a resolved dependency instead of from REPO_ROOT.
 */
function findNodeModulesDir(): string {
  let current = path.dirname(REQUIRE.resolve("js-yaml"));

  while (path.dirname(current) !== current) {
    if (path.basename(current) === "node_modules") {
      return current;
    }
    current = path.dirname(current);
  }

  throw new Error("cannot locate the node_modules directory that provides js-yaml");
}

/** A scripted `skillkit publish` stand-in, so the tests never touch a registry. */
const FAKE_CLI_SOURCE = [
  "#!/usr/bin/env node",
  'const fs = require("node:fs");',
  'const path = require("node:path");',
  "",
  "const logFile = process.env.FAKE_SKILLKIT_LOG;",
  'const mode = process.env.FAKE_SKILLKIT_MODE || "success";',
  'const delayMs = Number(process.env.FAKE_SKILLKIT_DELAY_MS || "0");',
  "const argv = process.argv.slice(2);",
  "const target = argv[1];",
  "",
  "const record = (event, extra = {}) => {",
  "  if (!logFile) return;",
  "  const line = JSON.stringify({ event, at: Date.now(), pid: process.pid, ...extra });",
  '  fs.appendFileSync(logFile, line + "\\n");',
  "};",
  "",
  'if (argv[0] === "show") {',
  "  const ref = argv[1];",
  '  record("show", { ref, json: argv.includes("--output-format") });',
  '  fetch(process.env.SKILLKIT_REGISTRY + "/skills/" + ref)',
  "    .then(async (response) => {",
  "      if (!response.ok) {",
  '        const message = response.status === 404 ? "HTTP 404: Skill not found" : "HTTP " + response.status + ": " + response.statusText;',
  '        process.stdout.write(JSON.stringify({ success: false, command: "show", error: { message } }));',
  "        process.exitCode = 1;",
  "        return;",
  "      }",
  "      const data = await response.json();",
  '      const versions = (data.versions || []).map((v) => (typeof v === "string" ? { version: v } : v));',
  '      process.stdout.write(JSON.stringify({ success: true, command: "show", data: { ref, local: null, registry: { ref, versions } } }));',
  "    })",
  "    .catch((error) => {",
  '      process.stderr.write(String(error) + "\\n");',
  "      process.exitCode = 1;",
  "    });",
  "  return;",
  "}",
  "",
  "let manifest = null;",
  "try {",
  '  manifest = fs.readFileSync(path.join(target, "SKILL.md"), "utf8");',
  "} catch {",
  "  manifest = null;",
  "}",
  "",
  'record("start", { target, manifest, argv });',
  "",
  "setTimeout(() => {",
  '  if (mode === "failure") {',
  '    record("end", { code: 3 });',
  '    process.stderr.write("registry unreachable\\n");',
  "    process.exitCode = 3;",
  "    return;",
  "  }",
  "",
  '  if (mode === "conflict") {',
  '    record("end", { code: 1 });',
  '    process.stderr.write("Error: HTTP 409: Conflict\\n");',
  "    process.exitCode = 1;",
  "    return;",
  "  }",
  "",
  '  record("end", { code: 0 });',
  '  process.stdout.write("Packing skill...\\nUploading package...\\n✓ Published " + target + "\\n");',
  "}, delayMs);",
  "",
].join("\n");

interface SkillFixture {
  org: string;
  name: string;
  version: string;
  draft?: boolean;
}

interface Project {
  root: string;
  script: string;
  cliDir: string;
  logFile: string;
}

interface RegistryOptions {
  /** Published versions per `<org>/<name>` ref; every other ref answers 404. */
  versions?: Record<string, string[]>;
  /** Answer every request with HTML, like a web app that is not the registry. */
  html?: boolean;
  /** Answer every request with HTTP 401. */
  rejectToken?: boolean;
}

interface FakeRegistry {
  url: string;
  requests: string[];
  close: () => Promise<void>;
}

interface PublishRun {
  status: number | null;
  output: string;
}

interface PublishEvent {
  event: "start" | "end" | "show";
  ref?: string;
  json?: boolean;
  at: number;
  pid: number;
  target?: string;
  manifest?: string | null;
  argv?: string[];
  code?: number;
}

const tempDirs: string[] = [];

/** Create a temporary directory that is removed when the suite finishes. */
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/** Render a canonical SKILL.md for a fixture skill. */
function renderSkill(skill: SkillFixture): string {
  const lines = [
    "---",
    `name: ${skill.name}`,
    `description: Fixture skill ${skill.name}.`,
    "license: MIT",
    "metadata:",
    `  organization: ${skill.org}`,
    `  author: ${skill.org}`,
    `  version: "${skill.version}"`,
    `  homepage: https://example.com/${skill.org}/${skill.name}`,
  ];

  if (skill.draft !== undefined) {
    lines.push(`  draft: ${skill.draft}`);
  }

  lines.push("---", "", `# ${skill.name}`, "", "Fixture body.", "");

  return lines.join("\n");
}

/**
 * Build a throwaway repository: the real publisher script, a symlinked `node_modules`, the
 * requested skills and a stand-in CLI on PATH.
 */
function createProject(skills: SkillFixture[]): Project {
  const root = makeTempDir("push-skills-project-");
  fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(root, "scripts", "push-skills.js"));
  fs.copyFileSync(path.join(REPO_ROOT, "package.json"), path.join(root, "package.json"));
  fs.symlinkSync(findNodeModulesDir(), path.join(root, "node_modules"), "dir");

  for (const skill of skills) {
    const dir = path.join(root, "skills", skill.org, skill.name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), renderSkill(skill), "utf8");
  }

  const cliDir = makeTempDir("push-skills-cli-");
  fs.writeFileSync(path.join(cliDir, "skillkit"), FAKE_CLI_SOURCE, { mode: 0o755 });

  return {
    root,
    script: path.join(root, "scripts", "push-skills.js"),
    cliDir,
    logFile: path.join(makeTempDir("push-skills-log-"), "events.ndjson"),
  };
}

/** Start an in-process stand-in for the registry REST API. */
async function startRegistry(options: RegistryOptions = {}): Promise<FakeRegistry> {
  const requests: string[] = [];

  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    requests.push(`${request.method ?? "GET"} ${url.pathname}`);

    const sendJson = (status: number, payload: unknown): void => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(payload));
    };

    if (options.html) {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<html><head><title>Some other app</title></head><body></body></html>");
      return;
    }

    if (options.rejectToken) {
      sendJson(401, { error: "unauthorized" });
      return;
    }

    if (url.pathname === "/skills") {
      sendJson(200, [{ name: "zlink-cloudtech/example", latestVersion: "1.0.0" }]);
      return;
    }

    const match = url.pathname.match(/^\/skills\/([^/]+)\/([^/]+)$/);
    if (match) {
      const ref = `${decodeURIComponent(match[1])}/${decodeURIComponent(match[2])}`;
      const versions = options.versions?.[ref];

      if (!versions) {
        sendJson(404, { error: "not found" });
        return;
      }

      sendJson(200, { name: ref, versions: versions.map((version) => ({ version })) });
      return;
    }

    sendJson(404, { error: "not found" });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/**
 * Run the publisher with the stand-in CLI ahead of the real one on PATH.
 *
 * The child is spawned asynchronously: the stand-in registry lives in this process, so blocking
 * the event loop with `spawnSync` would starve it and stall every pre-flight request.
 */
function runPush(
  project: Project,
  args: string[],
  env: Record<string, string> = {},
): Promise<PublishRun> {
  const home = makeTempDir("push-skills-home-");

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [project.script, ...args], {
      cwd: project.root,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        // An isolated HOME keeps the developer's ~/.skillkitrc.json out of the run.
        HOME: home,
        USERPROFILE: home,
        PATH: `${project.cliDir}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_SKILLKIT_LOG: project.logFile,
        SKILLKIT_REGISTRY: "",
        SKILLKIT_TOKEN: "",
        ...env,
      },
    });

    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (data: string) => {
      stdout += data;
    });
    child.stderr.on("data", (data: string) => {
      stderr += data;
    });

    child.on("close", (status) => {
      resolve({ status, output: `${stdout}${stderr}` });
    });
  });
}

/** Read the stand-in CLI's recorded start/end events. */
function readEvents(project: Project): PublishEvent[] {
  if (!fs.existsSync(project.logFile)) return [];

  return fs
    .readFileSync(project.logFile, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as PublishEvent);
}

/** Replay the events to find the peak number of concurrently running publishes. */
function peakConcurrency(project: Project): number {
  const boundaries = readEvents(project)
    .filter((event) => event.event === "start" || event.event === "end")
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
function startedPublishes(project: Project): number {
  return readEvents(project).filter((event) => event.event === "start").length;
}

/** Publish invocations the CLI recorded, with the target path and argv. */
function publishStarts(project: Project): PublishEvent[] {
  return readEvents(project).filter((event) => event.event === "start");
}

/** `skillkit show` queries the script made while checking published versions. */
function showQueries(project: Project): PublishEvent[] {
  return readEvents(project).filter((event) => event.event === "show");
}

/** Number of skills the run discovered, taken from its own output. */
function discoveredSkills(output: string): number {
  const match = output.match(/Found (\d+) skill\(s\)/);
  expect(match).not.toBeNull();
  return Number(match?.[1]);
}

const FIXTURES: SkillFixture[] = [
  { org: "acme", name: "alpha", version: "1.0.0" },
  { org: "acme", name: "beta", version: "2.0.0" },
  { org: "acme", name: "gamma", version: "3.0.0" },
];

afterAll(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * Regression coverage for the batch publisher: pre-flight checks stop a run before the first
 * upload, and every publish really runs as a `skillkit publish` child process.
 */
describe.skipIf(process.platform === "win32")("push-skills publisher", () => {
  describe("pre-flight checks", () => {
    it("aborts before publishing when no token is configured", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`]);

        expect(status).toBe(1);
        expect(output).toContain("No registry token configured");
        expect(output).toContain("Aborted before publishing anything.");
        expect(startedPublishes(project)).toBe(0);
      } finally {
        await registry.close();
      }
    });

    it("aborts when the registry is unreachable", async () => {
      const project = createProject(FIXTURES);

      const { status, output } = await runPush(project, ["--registry=http://127.0.0.1:1"], {
        SKILLKIT_TOKEN: "test-token",
      });

      expect(status).toBe(1);
      expect(output).toContain("Registry unreachable");
      expect(startedPublishes(project)).toBe(0);
    });

    it("aborts when the registry URL is a different web app", async () => {
      const registry = await startRegistry({ html: true });
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
        });

        expect(status).toBe(1);
        expect(output).toContain("is not the skillkit registry API");
        expect(output).toContain("Some other app");
        expect(startedPublishes(project)).toBe(0);
      } finally {
        await registry.close();
      }
    });

    it("aborts when the registry rejects the token", async () => {
      const registry = await startRegistry({ rejectToken: true });
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "stale-token",
        });

        expect(status).toBe(1);
        expect(output).toContain("rejected the configured token");
        expect(startedPublishes(project)).toBe(0);
      } finally {
        await registry.close();
      }
    });

    it("publishes without a token when --no-auth is passed", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [
          "--no-auth",
          `--registry=${registry.url}`,
        ]);

        expect(status).toBe(0);
        expect(output).toContain("Summary: 3 pushed, 0 failed");
        expect(publishStarts(project)).toHaveLength(3);
        for (const start of publishStarts(project)) {
          expect(start.argv).toContain("--no-auth");
        }
      } finally {
        await registry.close();
      }
    });
  });

  describe("duplicate versions", () => {
    it("skips a version that is already published instead of failing with 409", async () => {
      const registry = await startRegistry({ versions: { "acme/alpha": ["1.0.0"] } });
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
        });

        expect(status).toBe(0);
        expect(output).toContain("1 skipped (already published)");
        expect(output).toContain("acme/alpha@1.0.0: already published");
        expect(startedPublishes(project)).toBe(2);
        expect(registry.requests).toContain("GET /skills/acme/alpha");

        // The existence check goes through the skillkit CLI (JSON output), not a raw HTTP call.
        const shows = showQueries(project);
        expect(shows.map((event) => event.ref)).toContain("acme/alpha");
        expect(shows.every((event) => event.json)).toBe(true);
      } finally {
        await registry.close();
      }
    });

    it("treats a 409 from the CLI as already published", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
          FAKE_SKILLKIT_MODE: "conflict",
          FAKE_SKILLKIT_DELAY_MS: "10",
        });

        expect(status).toBe(0);
        expect(output).toContain("0 pushed, 0 failed, 3 skipped (already published)");
        expect(output).not.toContain("HTTP 409: Conflict");
      } finally {
        await registry.close();
      }
    });
  });

  describe("duplicate versions", () => {
    it("still publishes a new version when only an older one exists", async () => {
      const registry = await startRegistry({ versions: { "acme/alpha": ["0.9.0"] } });
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
        });

        expect(status).toBe(0);
        expect(output).toContain("Summary: 3 pushed, 0 failed");
        expect(showQueries(project).map((event) => event.ref)).toContain("acme/alpha");
        expect(startedPublishes(project)).toBe(3);
      } finally {
        await registry.close();
      }
    });
  });

  describe("drafts", () => {
    const DRAFT_FIXTURES: SkillFixture[] = [
      { org: "acme", name: "alpha", version: "1.0.0" },
      { org: "acme", name: "drafty", version: "0.1.0", draft: true },
    ];

    it("skips drafts by default and never prompts", async () => {
      const registry = await startRegistry();
      const project = createProject(DRAFT_FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
        });

        expect(status).toBe(0);
        expect(output).toContain("acme/drafty@0.1.0 (draft)");
        expect(output).toContain("1 skipped (draft)");
        expect(output).not.toContain("Publish it as a formal release?");
        expect(publishStarts(project)).toHaveLength(1);
      } finally {
        await registry.close();
      }
    });

    it("publishes a promoted copy with --include-drafts --yes and leaves the source untouched", async () => {
      const registry = await startRegistry();
      const project = createProject(DRAFT_FIXTURES);
      const sourceDir = path.join(project.root, "skills", "acme", "drafty");

      try {
        const { status, output } = await runPush(
          project,
          ["--include-drafts", "--yes", `--registry=${registry.url}`],
          { SKILLKIT_TOKEN: "test-token" },
        );

        expect(status).toBe(0);
        expect(output).toContain("Summary: 2 pushed, 0 failed");
        expect(output).not.toContain("skipped (draft)");

        const draftPublish = publishStarts(project).find((start) =>
          start.manifest?.includes("drafty"),
        );
        expect(draftPublish).toBeDefined();
        expect(draftPublish?.target).not.toBe(sourceDir);
        expect(draftPublish?.manifest).toContain("draft: false");

        // The workspace copy must keep its draft flag: promotion happens on the staged copy.
        expect(fs.readFileSync(path.join(sourceDir, "SKILL.md"), "utf8")).toContain("draft: true");
      } finally {
        await registry.close();
      }
    });

    it("skips drafts when there is no terminal to confirm on", async () => {
      const registry = await startRegistry();
      const project = createProject(DRAFT_FIXTURES);

      try {
        const { status, output } = await runPush(
          project,
          ["--include-drafts", `--registry=${registry.url}`],
          { SKILLKIT_TOKEN: "test-token" },
        );

        expect(status).toBe(0);
        expect(output).toContain("1 skipped (draft)");
        expect(output).toContain("pass --yes to promote it");
        expect(startedPublishes(project)).toBe(1);
      } finally {
        await registry.close();
      }
    });
  });

  describe("publishing", () => {
    it("reports every skill as pushed when the CLI succeeds", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
          FAKE_SKILLKIT_DELAY_MS: "40",
        });

        expect(status).toBe(0);
        expect(output).not.toContain("cli.on is not a function");
        const total = discoveredSkills(output);
        expect(total).toBe(FIXTURES.length);
        expect(output).toContain(`Summary: ${total} pushed, 0 failed`);
        expect(startedPublishes(project)).toBe(total);
      } finally {
        await registry.close();
      }
    });

    it("surfaces the CLI stderr when publishing fails", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(project, [`--registry=${registry.url}`], {
          SKILLKIT_TOKEN: "test-token",
          FAKE_SKILLKIT_MODE: "failure",
          FAKE_SKILLKIT_DELAY_MS: "10",
        });

        expect(status).toBe(0);
        expect(output).not.toContain("cli.on is not a function");
        expect(output).toContain("registry unreachable");
        expect(output).toContain("Summary: 0 pushed, 3 failed");
      } finally {
        await registry.close();
      }
    });

    it("never runs more publishes than --parallel allows", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(
          project,
          ["--parallel=2", `--registry=${registry.url}`],
          { SKILLKIT_TOKEN: "test-token", FAKE_SKILLKIT_DELAY_MS: "120" },
        );

        expect(status).toBe(0);
        expect(output).toContain("Pushing with concurrency=2");
        expect(output).toContain("Summary: 3 pushed, 0 failed");
        expect(startedPublishes(project)).toBe(3);
        expect(peakConcurrency(project)).toBe(2);
      } finally {
        await registry.close();
      }
    });

    it("accepts a space-separated --parallel value", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(
          project,
          ["--parallel", "2", `--registry=${registry.url}`],
          { SKILLKIT_TOKEN: "test-token", FAKE_SKILLKIT_DELAY_MS: "120" },
        );

        expect(status).toBe(0);
        expect(output).toContain("Pushing with concurrency=2");
        expect(peakConcurrency(project)).toBe(2);
      } finally {
        await registry.close();
      }
    });

    it("falls back to sequential publishing for an invalid --parallel value", async () => {
      const registry = await startRegistry();
      const project = createProject(FIXTURES);

      try {
        const { status, output } = await runPush(
          project,
          ["--parallel=abc", `--registry=${registry.url}`],
          { SKILLKIT_TOKEN: "test-token", FAKE_SKILLKIT_DELAY_MS: "10" },
        );

        expect(status).toBe(0);
        expect(output).toContain('Invalid --parallel value "abc"');
        expect(output).toContain("Pushing with concurrency=1");
        expect(peakConcurrency(project)).toBe(1);
      } finally {
        await registry.close();
      }
    });
  });

  describe("dry run", () => {
    it("reports drafts without contacting the registry or spawning the CLI", async () => {
      const project = createProject([
        { org: "acme", name: "alpha", version: "1.0.0" },
        { org: "acme", name: "drafty", version: "0.1.0", draft: true },
      ]);

      const { status, output } = await runPush(project, ["--dry-run"]);

      expect(status).toBe(0);
      expect(output).toContain("Would push 1 skill(s)");
      expect(output).toContain("1 skipped (draft)");
      expect(startedPublishes(project)).toBe(0);
    });
  });
});

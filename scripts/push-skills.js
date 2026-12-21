#!/usr/bin/env node
/**
 * Auto-push script: discovers every skill under `skills/` and publishes it to the registry.
 *
 * Skills are discovered from `skills/<author>/<name>/SKILL.md`; the metadata is read from the
 * YAML frontmatter (canonical `metadata` block, with legacy flat fields still tolerated).
 * Directories without a valid SKILL.md are skipped with a warning.
 *
 * The run is split into a pre-flight phase and a publish phase. Pre-flight answers every question
 * that would otherwise fail halfway through the batch — is there a token, does the CLI exist, is
 * the registry actually a skillkit registry, is the version already published, is this a draft —
 * and stops the run before the first upload when something is wrong.
 *
 * Usage:
 *   node scripts/push-skills.js [--dry-run] [--parallel=N] [--registry=URL] [--token=TOKEN]
 *                               [--include-drafts] [--yes] [--no-auth]
 *
 * Options also accept a space-separated value (`--parallel 4`). `--parallel` caps the number of
 * concurrent `skillkit publish` processes; an invalid value falls back to 1 (sequential).
 *
 * Skills marked `draft: true` are skipped unless `--include-drafts` is passed; in that case each
 * draft is confirmed interactively (or accepted with `--yes`) and published from a staged copy
 * whose `draft` flag is set to false, so the workspace SKILL.md is never rewritten.
 *
 * Environment variables:
 *   SKILLKIT_REGISTRY - Override registry URL
 *   SKILLKIT_TOKEN    - Override registry token
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const skillsDir = path.resolve(rootDir, "skills");

// Fields that live under `metadata` in the canonical SKILL.md frontmatter
const METADATA_FIELDS = ["organization", "author", "version", "homepage", "tags", "files", "draft"];

// Fields every discoverable skill must declare
const REQUIRED_FIELDS = ["name", "version", "author"];

// <major>.<minor>.<patch> with optional pre-release/build suffixes
const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

// The CLI rejects names outside this pattern, so fail here instead of mid-batch
const NAME_REGEX = /^[a-z0-9_-]+$/;

// Registry probes must never hang the run
const REGISTRY_TIMEOUT_MS = 10_000;

// Per-skill `skillkit show` probes must never hang the run either
const SKILLKIT_QUERY_TIMEOUT_MS = 15_000;

const SKILLKIT_INSTALL_HINT = "npm install -g @zlink-cloudtech/skillkit";

// Parse command line arguments
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");
const includeDrafts = args.includes("--include-drafts");
const assumeYes = args.includes("--yes") || args.includes("-y");
const noAuth = args.includes("--no-auth");

/**
 * Read an option in either supported form: `--name=value` or `--name value`.
 *
 * @param {string} name Option name without the leading dashes
 * @returns {string | undefined} Raw value, or undefined when the option is absent
 */
function readOption(name) {
  const inline = args.find((arg) => arg.startsWith(`--${name}=`));
  if (inline) {
    return inline.slice(name.length + 3);
  }

  const index = args.indexOf(`--${name}`);
  if (index !== -1 && index + 1 < args.length) {
    return args[index + 1];
  }

  return undefined;
}

/**
 * Parse a `--parallel` value.
 *
 * @param {string | undefined} raw Raw option value
 * @returns {number | null} Positive integer concurrency, or null when the value is invalid
 */
function parseConcurrency(raw) {
  if (raw === undefined) {
    return 1;
  }

  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

// Read ~/.skillkitrc.json for defaults
let fileConfig = {};
try {
  const configPath = path.join(os.homedir(), ".skillkitrc.json");
  const content = fs.readFileSync(configPath, "utf-8");
  fileConfig = JSON.parse(content);
} catch {
  // Config file doesn't exist or is invalid
}

// Determine final registry and token (with priority: CLI args > env vars > config file > defaults)
const registry =
  readOption("registry") ||
  process.env.SKILLKIT_REGISTRY ||
  fileConfig.registry ||
  "https://registry.skills.zlink.dev";

const token = readOption("token") || process.env.SKILLKIT_TOKEN || fileConfig.token || "";

const colors = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  blue: "\x1b[34m",
};

function log(message, color) {
  const prefix = color ? color : "";
  const reset = prefix ? colors.reset : "";
  console.log(`${prefix}${message}${reset}`);
}

/** A pre-flight check that failed in a way the user must fix before pushing. */
class PreflightError extends Error {
  /**
   * @param {string} message One-line statement of the problem
   * @param {string[]} [hints] Actionable follow-up lines
   */
  constructor(message, hints = []) {
    super(message);
    this.name = "PreflightError";
    this.hints = hints;
  }
}

/**
 * Parse the YAML frontmatter block of a SKILL.md file.
 *
 * @param {string} content Raw SKILL.md content
 * @returns {Record<string, unknown> | null} Parsed frontmatter, or null when absent/invalid
 */
function parseFrontmatter(content) {
  if (!content.startsWith("---")) {
    return null;
  }

  const endMatch = content.slice(3).match(/\r?\n---(?:\s*\r?\n|$)/);
  if (!endMatch) {
    return null;
  }

  const yamlContent = content.slice(3, 3 + endMatch.index);

  try {
    const parsed = yaml.load(yamlContent, { schema: yaml.JSON_SCHEMA });
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Normalize SKILL.md frontmatter into a flat manifest.
 *
 * Canonical layout keeps `name`, `description` and `license` at the top level and
 * everything else under `metadata`. Legacy flat manifests are still accepted, with a
 * nested value winning over the top-level one field by field.
 *
 * @param {Record<string, unknown>} frontmatter Parsed SKILL.md frontmatter
 * @returns {Record<string, unknown>} Flat manifest
 */
function normalizeManifest(frontmatter) {
  const metadata =
    typeof frontmatter.metadata === "object" &&
    frontmatter.metadata !== null &&
    !Array.isArray(frontmatter.metadata)
      ? frontmatter.metadata
      : {};

  const manifest = {
    name: frontmatter.name,
    description: frontmatter.description,
    license: frontmatter.license,
  };

  for (const field of METADATA_FIELDS) {
    manifest[field] = metadata[field] ?? frontmatter[field];
  }

  return manifest;
}

function findSkills() {
  const skills = [];

  if (!fs.existsSync(skillsDir)) {
    log(`Skills directory not found: ${skillsDir}`, colors.yellow);
    return skills;
  }

  // Scan: skills/<author>/<skill-name>/
  const authors = fs.readdirSync(skillsDir);

  for (const author of authors) {
    if (author.startsWith(".")) continue;

    const authorPath = path.resolve(skillsDir, author);
    const stat = fs.statSync(authorPath);
    if (!stat.isDirectory()) continue;

    const skillNames = fs.readdirSync(authorPath);

    for (const skillName of skillNames) {
      if (skillName.startsWith(".")) continue;

      const skillPath = path.resolve(authorPath, skillName);
      const stat = fs.statSync(skillPath);
      if (!stat.isDirectory()) continue;

      const manifestPath = path.resolve(skillPath, "SKILL.md");

      // Check if SKILL.md exists
      if (!fs.existsSync(manifestPath)) {
        log(`  ⚠ Skipping ${author}/${skillName} (no SKILL.md found)`, colors.yellow);
        continue;
      }

      // Read and parse the SKILL.md frontmatter
      let manifest;
      try {
        const content = fs.readFileSync(manifestPath, "utf-8");
        const frontmatter = parseFrontmatter(content);
        if (!frontmatter) {
          log(`  ⚠ Skipping ${author}/${skillName} (invalid SKILL.md frontmatter)`, colors.yellow);
          continue;
        }
        manifest = normalizeManifest(frontmatter);
      } catch {
        log(`  ⚠ Skipping ${author}/${skillName} (cannot read SKILL.md)`, colors.yellow);
        continue;
      }

      // Skip vendor copies and other directories that are not real skills
      const missing = REQUIRED_FIELDS.filter(
        (field) => typeof manifest[field] !== "string" || manifest[field].trim() === "",
      );
      if (missing.length > 0) {
        log(
          `  ⚠ Skipping ${author}/${skillName} (SKILL.md missing required field: ${missing.join(", ")})`,
          colors.yellow,
        );
        continue;
      }

      skills.push({
        author,
        name: manifest.name,
        ref: `${manifest.organization || author}/${manifest.name}`,
        path: skillPath,
        manifest,
        draft: manifest.draft === true,
      });
    }
  }

  return skills;
}

/**
 * Resolve the skillkit entry point.
 *
 * A repository that vendors the monorepo (agent-skills layout) publishes through its own
 * freshly built CLI; a standalone skills repository publishes through the installed
 * `skillkit` binary instead.
 *
 * @returns {{ command: string, args: string[] }}
 */
function resolveCliCommand() {
  const vendoredCli = path.resolve(rootDir, "cli/dist/index.js");
  if (fs.existsSync(vendoredCli)) {
    return { command: process.execPath, args: [vendoredCli] };
  }

  const localBin = path.resolve(rootDir, "node_modules/.bin/skillkit");
  if (fs.existsSync(localBin)) {
    return { command: localBin, args: [] };
  }

  return { command: "skillkit", args: [] };
}

/**
 * Tell whether a command can actually be executed.
 *
 * @param {string} command Executable path, or a bare name looked up on PATH
 * @returns {boolean} True when the file exists and is executable
 */
function commandExists(command) {
  const isExecutable = (candidate) => {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };

  if (path.isAbsolute(command) || command.includes(path.sep)) {
    return isExecutable(command);
  }

  const extensions = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  const pathValue = process.env.PATH ?? "";

  return pathValue
    .split(path.delimiter)
    .filter(Boolean)
    .some((dir) =>
      extensions.some((extension) => isExecutable(path.join(dir, command + extension))),
    );
}

/**
 * Build the Authorization header for registry requests.
 *
 * @returns {Record<string, string>} Header object, empty when no token is configured
 */
function authHeaders() {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * GET a registry endpoint with a hard timeout.
 *
 * @param {string} pathname Absolute API path, e.g. `/skills/zlink-cloudtech/mcp-builder`
 * @returns {Promise<{ url: string, response: Response }>} Requested URL and raw response
 */
async function registryGet(pathname) {
  try {
    const url = new URL(pathname, registry).toString();
    const response = await fetch(url, {
      headers: authHeaders(),
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
    return { url, response };
  } catch (error) {
    const timedOut =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    const detail = timedOut
      ? `timed out after ${REGISTRY_TIMEOUT_MS / 1000}s`
      : error instanceof Error
        ? error.message
        : String(error);
    throw new Error(detail, { cause: error });
  }
}

/**
 * Describe a URL that answered with something other than the skillkit registry API.
 *
 * @param {string} url Requested URL
 * @param {Response} response Response that failed the JSON check
 * @param {string} body Raw response body
 * @returns {string[]} Hint lines
 */
function describeUnexpectedRegistryResponse(url, response, body) {
  const contentType = response.headers.get("content-type") || "no content-type";
  const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : null;

  const hints = [`${url} answered with ${contentType} instead of JSON`];
  if (title) {
    hints.push(`The page title is "${title}", which is not a skillkit registry.`);
  }
  if (response.url && response.url !== url) {
    hints.push(`It redirected to ${response.url}.`);
  }
  hints.push(
    "Point --registry / SKILLKIT_REGISTRY / ~/.skillkitrc.json at the registry URL " +
      "(for example http://localhost:4000), then re-run.",
  );

  return hints;
}

/**
 * Verify that the registry answers the skillkit REST API before anything is uploaded.
 *
 * @returns {Promise<{ skillCount: number | null }>} Probe result
 * @throws {PreflightError} When the registry is unreachable, rejects the token, or is not a registry
 */
async function probeRegistry() {
  let url;
  let response;

  try {
    ({ url, response } = await registryGet("/skills"));
  } catch (error) {
    throw new PreflightError(`Registry unreachable at ${registry}: ${error.message}`, [
      "Start the registry, or point --registry / SKILLKIT_REGISTRY / ~/.skillkitrc.json at it.",
    ]);
  }

  if (response.status === 401 || response.status === 403) {
    throw new PreflightError(`Registry rejected the configured token (HTTP ${response.status})`, [
      "Refresh it with 'skillkit config set-token <token>', or set SKILLKIT_TOKEN.",
      "Use --no-auth only for a local development registry.",
    ]);
  }

  const body = await response.text();
  let payload;
  let isJson = true;
  try {
    payload = JSON.parse(body);
  } catch {
    isJson = false;
  }

  if (!response.ok) {
    // A JSON error body means a real registry; anything else (an HTML app, a proxy page) means
    // the URL is not the registry at all — never worth uploading a single package to.
    if (!isJson) {
      throw new PreflightError(
        `${url} is not the skillkit registry API`,
        describeUnexpectedRegistryResponse(url, response, body),
      );
    }

    const detail = typeof payload?.error === "string" ? `: ${payload.error}` : "";
    throw new PreflightError(`Registry answered HTTP ${response.status} for ${url}${detail}`);
  }

  if (!isJson) {
    throw new PreflightError(
      `${url} is not the skillkit registry API`,
      describeUnexpectedRegistryResponse(url, response, body),
    );
  }

  const skillCount = Array.isArray(payload)
    ? payload.length
    : Array.isArray(payload?.skills)
      ? payload.skills.length
      : null;

  return { skillCount };
}

/**
 * Ask the skillkit CLI which versions of a skill are already published.
 *
 * `skillkit show <ref> --output-format json` is the CLI's own view of the registry: it resolves
 * the same registry/token configuration and the same ref as `skillkit publish`, so the
 * existence check can never disagree with the upload about where to look.
 *
 * @param {{ ref: string, manifest: { version: unknown } }} skill Discovered skill
 * @returns {Promise<{ state: "new" | "published" | "unknown", detail?: string, published?: string[] }>}
 *   Version state ("unknown" when it cannot be checked), plus the details for that case
 * @throws {PreflightError} When the registry rejects the token or the CLI cannot answer
 */
async function fetchVersionState(skill) {
  const result = await runSkillkit(["show", skill.ref, "--output-format", "json"], {
    timeoutMs: SKILLKIT_QUERY_TIMEOUT_MS,
  });

  if (result.error) {
    return { state: "unknown", detail: result.error };
  }

  let payload = null;
  try {
    payload = JSON.parse(result.stdout);
  } catch {
    // Not JSON: an older skillkit without --output-format, or an unexpected failure.
  }

  if (payload === null) {
    const detail =
      result.stderr.trim() ||
      result.stdout.trim() ||
      `skillkit show exited with code ${result.code}`;

    if (/unknown option|output-format/i.test(detail)) {
      throw new PreflightError(
        "The installed skillkit does not support 'show --output-format json'",
        ["Upgrade it with: npm install -g @zlink-cloudtech/skillkit@latest (needs >= 1.11)"],
      );
    }

    return { state: "unknown", detail };
  }

  if (payload.success === true) {
    const versions = Array.isArray(payload.data?.registry?.versions)
      ? payload.data.registry.versions
      : [];
    const published = versions
      .map((entry) => (typeof entry === "string" ? entry : entry?.version))
      .filter((version) => typeof version === "string");

    return {
      state: published.includes(String(skill.manifest.version)) ? "published" : "new",
      published,
    };
  }

  const message =
    typeof payload.error?.message === "string" ? payload.error.message : "skillkit show failed";
  const code = payload.error?.code;

  // A 404 means nobody has published this skill yet — the normal path for a new skill.
  if (code === "not_found" || code === "version_not_found" || /\bHTTP 404\b/.test(message)) {
    return { state: "new" };
  }

  if (/\bHTTP 40[13]\b/.test(message)) {
    throw new PreflightError(
      `Registry rejected the configured token (${message}) while checking ${skill.ref}`,
      ["Refresh it with 'skillkit config set-token <token>', or set SKILLKIT_TOKEN."],
    );
  }

  return { state: "unknown", detail: message };
}

/**
 * Ask a yes/no question on the terminal.
 *
 * @param {string} question Prompt text
 * @returns {Promise<boolean>} True only for an explicit "y"/"yes"
 */
async function askYesNo(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  try {
    const answer = await rl.question(question);
    return /^(y|yes)$/i.test(answer.trim());
  } catch {
    // stdin was closed (non-interactive run); treat it as "no".
    return false;
  } finally {
    rl.close();
  }
}

/**
 * Rewrite `draft: true` to `draft: false` inside the frontmatter block only.
 *
 * @param {string} content Raw SKILL.md content
 * @returns {string} Patched content
 * @throws {Error} When the frontmatter has no rewritable draft declaration
 */
function demoteDraftFlag(content) {
  const endMatch = content.startsWith("---")
    ? content.slice(3).match(/\r?\n---(?:\s*\r?\n|$)/)
    : null;
  if (!endMatch) {
    throw new Error("SKILL.md frontmatter block not found");
  }

  const boundary = 3 + endMatch.index;
  const head = content.slice(0, boundary);
  const rest = content.slice(boundary);
  const patched = head.replace(
    /^([ \t]*)draft:[ \t]*(?:true|"true")[ \t]*(?:#.*)?$/m,
    "$1draft: false",
  );

  if (patched === head) {
    throw new Error("could not rewrite 'draft: true' in the staged SKILL.md");
  }

  return patched + rest;
}

/**
 * Copy a draft skill to a temporary directory and clear its draft flag there.
 *
 * Publishing the copy instead of the workspace lets `--include-drafts` promote a draft without
 * rewriting the repository's SKILL.md (which the CLI does when it prompts in place).
 *
 * @param {{ path: string }} skill Discovered skill
 * @returns {{ path: string, cleanup: () => void }} Staged skill path and its cleanup callback
 */
function stageDraftSkill(skill) {
  const stagingRoot = fs.mkdtempSync(path.join(os.tmpdir(), "push-skills-draft-"));
  const stagedPath = path.join(stagingRoot, path.basename(skill.path));

  try {
    fs.cpSync(skill.path, stagedPath, { recursive: true });

    const manifestPath = path.join(stagedPath, "SKILL.md");
    const raw = fs.readFileSync(manifestPath, "utf-8");
    fs.writeFileSync(manifestPath, demoteDraftFlag(raw), "utf-8");
  } catch (error) {
    fs.rmSync(stagingRoot, { recursive: true, force: true });
    throw error;
  }

  return {
    path: stagedPath,
    cleanup: () => fs.rmSync(stagingRoot, { recursive: true, force: true }),
  };
}

/**
 * Run one skillkit subcommand and collect its output.
 *
 * stdin is always closed: every prompt (draft promotion) is answered by this script before the
 * batch starts, so a child can never block — or silently exit on — a question nobody can see.
 *
 * @param {string[]} cliArgs Arguments placed after the resolved CLI entry point
 * @param {{ timeoutMs?: number }} [options] Optional hard-kill timer
 * @returns {Promise<{ code: number | null, signal: NodeJS.Signals | null, stdout: string,
 *   stderr: string, error?: string, timedOut?: boolean }>} Process outcome
 */
function runSkillkit(cliArgs, options = {}) {
  const cli = resolveCliCommand();
  const env = {
    ...process.env,
    SKILLKIT_REGISTRY: registry,
    SKILLKIT_TOKEN: token,
  };

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer = null;

    // A failed spawn emits "error" and then "close"; settle on whichever arrives first.
    const settle = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    const spawnFailure = (reason) => ({
      code: null,
      signal: null,
      stdout,
      stderr,
      error: `Cannot run "${cli.command}". Install it with: ${SKILLKIT_INSTALL_HINT} (${reason})`,
    });

    let child;
    try {
      child = spawn(cli.command, [...cli.args, ...cliArgs], {
        cwd: rootDir,
        stdio: ["ignore", "pipe", "pipe"],
        env,
      });
    } catch (error) {
      settle(spawnFailure(error instanceof Error ? error.message : String(error)));
      return;
    }

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");

    child.stdout?.on("data", (data) => {
      stdout += data;
    });

    child.stderr?.on("data", (data) => {
      stderr += data;
    });

    child.on("error", (error) => {
      settle(spawnFailure(error.message));
    });

    if (options.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        child.kill("SIGTERM");
        settle({
          code: null,
          signal: null,
          stdout,
          stderr,
          timedOut: true,
          error: `skillkit ${cliArgs[0] ?? ""} timed out after ${options.timeoutMs}ms`,
        });
      }, options.timeoutMs);
    }

    child.on("close", (code, signal) => {
      settle({ code, signal, stdout, stderr });
    });
  });
}

/**
 * Run `skillkit publish` once.
 *
 * @param {string} skillPath Directory (or package) to publish
 * @returns {Promise<{ success: boolean, message: string }>} Publish outcome
 */
async function publishSkill(skillPath) {
  const result = await runSkillkit(["publish", skillPath, ...(noAuth ? ["--no-auth"] : [])]);

  if (result.error) {
    return { success: false, message: result.error };
  }

  if (result.code === 0) {
    return { success: true, message: result.stdout.trim() };
  }

  const detail =
    result.stderr.trim() ||
    result.stdout.trim() ||
    (result.signal ? `terminated by signal ${result.signal}` : `exited with code ${result.code}`);
  return { success: false, message: detail };
}

/**
 * Publish one skill, staging a promoted copy first when it is a confirmed draft.
 *
 * @param {{ path: string, promoteDraft?: boolean }} skill Skill to publish
 * @returns {Promise<{ skillRef: string, result: { success: boolean, message: string } }>} Outcome
 */
async function publishOne(skill) {
  const skillRef = `${skill.ref}@${skill.manifest.version}`;
  let staged = null;

  try {
    let targetPath = skill.path;
    if (skill.promoteDraft) {
      staged = stageDraftSkill(skill);
      targetPath = staged.path;
    }

    return { skillRef, result: await publishSkill(targetPath) };
  } catch (error) {
    return {
      skillRef,
      result: { success: false, message: error instanceof Error ? error.message : String(error) },
    };
  } finally {
    staged?.cleanup();
  }
}

/**
 * Classify a failed publish.
 *
 * @param {string} message Error text reported by the CLI
 * @returns {{ kind: "published" | "auth" | "failed", reason?: string, hints?: string[] }} Classification
 */
function classifyFailure(message) {
  if (/\bHTTP 409\b/.test(message)) {
    return {
      kind: "published",
      reason: "already published — bump metadata.version to publish again",
    };
  }

  if (/\bHTTP 40[13]\b/.test(message)) {
    return {
      kind: "auth",
      hints: ["Refresh the token with 'skillkit config set-token <token>', or set SKILLKIT_TOKEN."],
    };
  }

  return { kind: "failed" };
}

/**
 * Last non-empty line of a CLI success output, used as the inline result label.
 *
 * @param {string} message Full stdout of a successful publish
 * @returns {string} Summary line
 */
function lastLine(message) {
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines[lines.length - 1] : "published";
}

/**
 * Print the closing summary.
 *
 * @param {{ pushed: number, failed: number, skippedPublished: { skill: string, reason: string }[],
 *   skippedDraft: { skill: string, reason: string }[], errors: { skill: string, error: string }[] }} stats Run statistics
 * @param {number} total Number of discovered skills
 */
function printSummary(stats, total) {
  console.log("");

  const skippedParts = [];
  if (stats.skippedPublished.length > 0) {
    skippedParts.push(`${stats.skippedPublished.length} skipped (already published)`);
  }
  if (stats.skippedDraft.length > 0) {
    skippedParts.push(`${stats.skippedDraft.length} skipped (draft)`);
  }

  if (isDryRun) {
    const wouldPush = total - stats.skippedDraft.length - stats.skippedPublished.length;
    log(
      `[DRY RUN] Would push ${wouldPush} skill(s)${skippedParts.length > 0 ? `, ${skippedParts.join(", ")}` : ""}`,
      colors.blue,
    );
  } else {
    const parts = [`${stats.pushed} pushed`, `${stats.failed} failed`, ...skippedParts];
    log(`Summary: ${parts.join(", ")}`, colors.blue);
  }

  if (stats.errors.length > 0) {
    log("Errors:", colors.red);
    for (const err of stats.errors) {
      log(`  - ${err.skill}: ${err.error}`, colors.red);
    }
  }

  const skipped = [...stats.skippedPublished, ...stats.skippedDraft];
  if (skipped.length > 0) {
    log("Skipped:", colors.yellow);
    for (const entry of skipped) {
      log(`  - ${entry.skill}: ${entry.reason}`, colors.yellow);
    }
  }
}

/**
 * Run `worker` over `items` with at most `concurrency` calls in flight.
 *
 * @template T
 * @param {T[]} items Items to process
 * @param {number} concurrency Maximum number of concurrent workers
 * @param {(item: T) => Promise<void>} worker Per-item task
 */
async function runWithConcurrency(items, concurrency, worker) {
  let next = 0;

  const run = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  };

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => run()));
}

/**
 * Record a publish outcome in the run statistics.
 *
 * @param {object} stats Run statistics
 * @param {string} skillRef `<ref>@<version>`
 * @param {{ success: boolean, message: string }} result Publish outcome
 * @returns {"pushed" | "failed" | "published"} Outcome bucket
 */
function record(stats, skillRef, result) {
  if (result.success) {
    stats.pushed += 1;
    return "pushed";
  }

  const classification = classifyFailure(result.message);
  if (classification.kind === "published") {
    stats.skippedPublished.push({ skill: skillRef, reason: classification.reason });
    return "published";
  }

  stats.failed += 1;
  stats.errors.push({ skill: skillRef, error: result.message });
  return "failed";
}

async function pushSkillsSequential(skills, stats) {
  for (const skill of skills) {
    const skillRef = `${skill.ref}@${skill.manifest.version}`;
    process.stdout.write(`→ Pushing ${skillRef}... `);

    const { result } = await publishOne(skill);
    const bucket = record(stats, skillRef, result);

    if (bucket === "pushed") {
      log(lastLine(result.message), colors.green);
    } else if (bucket === "published") {
      log("skipped (already published)", colors.yellow);
    } else {
      log("FAILED", colors.red);
      log(`  ${result.message}`, colors.red);
      for (const hint of classifyFailure(result.message).hints ?? []) {
        log(`  ${hint}`, colors.dim);
      }
    }
  }
}

async function pushSkillsParallel(skills, concurrency, stats) {
  await runWithConcurrency(skills, concurrency, async (skill) => {
    const skillRef = `${skill.ref}@${skill.manifest.version}`;
    const { result } = await publishOne(skill);
    const bucket = record(stats, skillRef, result);

    if (bucket === "pushed") {
      log(`✓ ${skillRef}`, colors.green);
    } else if (bucket === "published") {
      log(`⚠ ${skillRef} skipped (already published)`, colors.yellow);
    } else {
      log(`✗ ${skillRef}`, colors.red);
      log(`  ${result.message}`, colors.red);
    }
  });
}

/**
 * Run every pre-flight check that can fail before the first upload.
 *
 * @param {{ ref: string, manifest: { version: unknown }, draft: boolean }[]} skills Discovered skills
 * @param {object} stats Run statistics, filled with already-published and draft skips
 * @returns {Promise<object[]>} Skills that should be pushed
 */
async function preflight(skills, stats) {
  log("Pre-flight checks:", colors.blue);

  // 1. The CLI must be runnable, otherwise every publish fails with the same spawn error.
  const cli = resolveCliCommand();
  const cliLabel = cli.args.length > 0 ? `${cli.command} ${cli.args.join(" ")}` : cli.command;
  if (!commandExists(cli.command)) {
    throw new PreflightError(`Cannot run the skillkit CLI (${cliLabel})`, [
      `Install it with: ${SKILLKIT_INSTALL_HINT}`,
    ]);
  }
  log(`  ✓ CLI: ${cliLabel}`, colors.dim);

  // 2. Authentication: without a token every publish fails, so stop here instead of N times.
  if (!noAuth && !token.trim()) {
    throw new PreflightError("No registry token configured", [
      "Run 'skillkit config set-token <token>', or set SKILLKIT_TOKEN / pass --token.",
      "Use --no-auth only for a local development registry.",
    ]);
  }
  log(`  ✓ Auth: ${noAuth ? "(disabled with --no-auth)" : `${token.slice(0, 3)}***`}`, colors.dim);

  // 3. The registry must actually speak the skillkit API before anything is uploaded.
  const { skillCount } = await probeRegistry();
  log(
    `  ✓ Registry: ${registry}${skillCount === null ? "" : ` (${skillCount} skill(s) listed)`}`,
    colors.dim,
  );

  // 4. Validate what the registry would reject, and detect versions that already exist.
  const pushable = [];

  for (const skill of skills) {
    const skillRef = `${skill.ref}@${skill.manifest.version}`;

    if (!NAME_REGEX.test(String(skill.name))) {
      stats.failed += 1;
      stats.errors.push({
        skill: skillRef,
        error: `invalid skill name "${skill.name}" (must match ${NAME_REGEX})`,
      });
      continue;
    }

    if (!SEMVER_REGEX.test(String(skill.manifest.version))) {
      stats.failed += 1;
      stats.errors.push({
        skill: skillRef,
        error: `invalid metadata.version "${skill.manifest.version}" (expected semver)`,
      });
      continue;
    }

    const versionState = await fetchVersionState(skill);
    if (versionState.state === "published") {
      stats.skippedPublished.push({
        skill: skillRef,
        reason: "already published — bump metadata.version to publish again",
      });
      continue;
    }

    if (versionState.state === "unknown") {
      log(
        `  ⚠ Could not verify ${skillRef} (${versionState.detail}); publishing anyway`,
        colors.yellow,
      );
    }

    pushable.push(skill);
  }

  // 5. Drafts are confirmed up front: a prompt in the middle of the batch cannot be answered,
  //    because each child runs with stdin closed.
  const drafts = pushable.filter((skill) => skill.draft);
  const approved = [];
  const remaining = [];

  for (const skill of pushable) {
    if (!skill.draft) {
      remaining.push(skill);
      continue;
    }

    const skillRef = `${skill.ref}@${skill.manifest.version}`;

    if (!includeDrafts) {
      stats.skippedDraft.push({
        skill: skillRef,
        reason: "draft — pass --include-drafts to publish as a formal release",
      });
      continue;
    }

    if (assumeYes) {
      approved.push(skill);
      continue;
    }

    if (!process.stdin.isTTY) {
      stats.skippedDraft.push({
        skill: skillRef,
        reason: "draft — no terminal to confirm on; pass --yes to promote it",
      });
      continue;
    }

    console.log("");
    const confirmed = await askYesNo(
      `⚠  ${skillRef} is marked as draft. Publish it as a formal release? (y/N) `,
    );
    if (confirmed) {
      approved.push(skill);
    } else {
      stats.skippedDraft.push({ skill: skillRef, reason: "draft — promotion declined" });
    }
  }

  for (const skill of approved) {
    skill.promoteDraft = true;
  }

  if (drafts.length > 0) {
    log(
      `  ✓ Drafts: ${approved.length} approved, ${stats.skippedDraft.length} skipped`,
      colors.dim,
    );
  }

  if (stats.skippedPublished.length > 0) {
    log(`  ✓ Already published: ${stats.skippedPublished.length} skill(s) skipped`, colors.dim);
  }

  console.log("");
  return [...remaining, ...approved];
}

async function main() {
  log("🚀 Skill Registry Push Tool", colors.blue);
  console.log("");

  // Show configuration
  log("Configuration:", colors.blue);
  log(`  Registry: ${registry}`, colors.dim);
  log(
    `  Token: ${token ? token.slice(0, 3) + "*".repeat(Math.max(0, token.length - 3)) : "(not set)"}`,
    colors.dim,
  );
  console.log("");

  // A repository that vendors the CLI is built here; a standalone skills repository
  // publishes through the installed `skillkit` and skips the build.
  const cliDistDir = path.resolve(rootDir, "cli/dist");
  const cliManifest = path.resolve(rootDir, "cli/package.json");
  if (fs.existsSync(cliManifest) && !fs.existsSync(cliDistDir)) {
    log("Building CLI...", colors.blue);
    try {
      execSync("pnpm --filter=@zlink-cloudtech/skillkit build", {
        cwd: rootDir,
        stdio: "inherit",
      });
    } catch {
      log("Failed to build CLI", colors.red);
      process.exit(1);
    }
  }

  // Discover skills
  log("Discovering skills...", colors.blue);
  const skills = findSkills();

  if (skills.length === 0) {
    log("No skills found to push", colors.yellow);
    return;
  }

  log(`Found ${skills.length} skill(s):`, colors.green);
  for (const skill of skills) {
    log(`  - ${skill.ref}@${skill.manifest.version}${skill.draft ? " (draft)" : ""}`);
  }
  console.log("");

  const stats = {
    pushed: 0,
    failed: 0,
    skippedPublished: [],
    skippedDraft: [],
    errors: [],
  };

  if (isDryRun) {
    log(`[DRY RUN MODE] Will not actually push any skills`, colors.yellow);
    console.log("");
    for (const skill of skills) {
      if (skill.draft) {
        stats.skippedDraft.push({
          skill: `${skill.ref}@${skill.manifest.version}`,
          reason: "draft — pass --include-drafts to publish as a formal release",
        });
      }
    }
  }

  let pushable;
  try {
    pushable = isDryRun ? [] : await preflight(skills, stats);
  } catch (error) {
    if (error instanceof PreflightError) {
      console.log("");
      log(`✗ Pre-flight failed: ${error.message}`, colors.red);
      for (const hint of error.hints) {
        log(`  ${hint}`, colors.yellow);
      }
      log("Aborted before publishing anything.", colors.yellow);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  // Push skills
  const rawParallel = readOption("parallel");
  const requestedParallel = parseConcurrency(rawParallel);
  if (rawParallel !== undefined && requestedParallel === null) {
    log(`Invalid --parallel value "${rawParallel}", falling back to concurrency=1`, colors.yellow);
  }
  const maxParallel = requestedParallel ?? 1;

  log(`Pushing with concurrency=${maxParallel}...`, colors.blue);

  if (isDryRun) {
    for (const skill of skills) {
      const skillRef = `${skill.ref}@${skill.manifest.version}`;
      if (skill.draft) {
        log(`→ Pushing ${skillRef}... (dry-run, draft skipped)`, colors.dim);
      } else {
        log(`→ Pushing ${skillRef}... (dry-run, skipped)`, colors.dim);
      }
    }
  } else if (pushable.length === 0) {
    log("Nothing to push — every discovered skill was skipped", colors.yellow);
  } else if (maxParallel === 1) {
    await pushSkillsSequential(pushable, stats);
  } else {
    await pushSkillsParallel(pushable, maxParallel, stats);
  }

  printSummary(stats, skills.length);
}

main().catch((err) => {
  log(`Fatal error: ${err.message}`, colors.red);
  process.exit(1);
});

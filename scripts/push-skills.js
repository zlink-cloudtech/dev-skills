#!/usr/bin/env node
/**
 * Auto-push script: Automatically discovers and pushes all skills from the skills/ directory
 * to the configured registry.
 *
 * Skills are discovered from `skills/<author>/<name>/SKILL.md`; the metadata is read from the
 * YAML frontmatter (canonical `metadata` block, with legacy flat fields still tolerated).
 * Directories without a valid SKILL.md are skipped with a warning.
 *
 * Usage:
 *   node scripts/push-skills.js [--dry-run] [--parallel=N] [--registry=URL] [--token=TOKEN]
 *
 * Options also accept a space-separated value (`--parallel 4`). `--parallel` caps the number of
 * concurrent `skillkit publish` processes; an invalid value falls back to 1 (sequential).
 *
 * Environment variables:
 *   SKILLKIT_REGISTRY - Override registry URL
 *   SKILLKIT_TOKEN    - Override registry token
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync, spawn } from "node:child_process";
import os from "node:os";
import yaml from "js-yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const skillsDir = path.resolve(rootDir, "skills");

// Fields that live under `metadata` in the canonical SKILL.md frontmatter
const METADATA_FIELDS = ["organization", "author", "version", "homepage", "tags", "files", "draft"];

// Fields every discoverable skill must declare
const REQUIRED_FIELDS = ["name", "version", "author"];

// Parse command line arguments
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");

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

async function publishSkill(skillPath) {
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

    // A failed spawn emits "error" and then "close"; settle on whichever arrives first.
    const settle = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const spawnFailure = (reason) => ({
      success: false,
      message:
        `Cannot run "${cli.command}". Install it with: npm install -g @zlink-cloudtech/skillkit` +
        ` (${reason})`,
    });

    let child;
    try {
      child = spawn(cli.command, [...cli.args, "publish", skillPath], {
        cwd: rootDir,
        // stdin stays closed so the CLI can never block waiting for input.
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

    child.on("close", (code, signal) => {
      if (code === 0) {
        settle({ success: true, message: stdout.trim() });
        return;
      }

      const detail =
        stderr.trim() ||
        stdout.trim() ||
        (signal ? `terminated by signal ${signal}` : `exited with code ${code}`);
      settle({ success: false, message: detail });
    });
  });
}

/**
 * Print the closing summary shared by both publishing modes.
 *
 * @param {number} total Number of discovered skills
 * @param {number} successCount Skills published successfully
 * @param {number} failureCount Skills that failed
 * @param {{ skill: string, error: string }[]} errors Collected failure details
 */
function printSummary(total, successCount, failureCount, errors) {
  console.log("");
  if (isDryRun) {
    log(`[DRY RUN] Would push ${total} skill(s)`, colors.blue);
    return;
  }

  log(`Summary: ${successCount} pushed, ${failureCount} failed`, colors.blue);
  if (errors.length > 0) {
    log("Errors:", colors.red);
    for (const err of errors) {
      log(`  - ${err.skill}: ${err.error}`, colors.red);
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

async function pushSkillsSequential(skills) {
  let successCount = 0;
  let failureCount = 0;
  const errors = [];

  for (const skill of skills) {
    const skillRef = `${skill.ref}@${skill.manifest.version}`;
    process.stdout.write(`→ Pushing ${skillRef}... `);

    if (isDryRun) {
      log("(dry-run, skipped)", colors.dim);
      successCount++;
      continue;
    }

    try {
      const result = await publishSkill(skill.path);
      if (result.success) {
        log(result.message, colors.green);
        successCount++;
      } else {
        log(`FAILED`, colors.red);
        log(`  ${result.message}`, colors.red);
        failureCount++;
        errors.push({ skill: skillRef, error: result.message });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log(`ERROR`, colors.red);
      log(`  ${message}`, colors.red);
      failureCount++;
      errors.push({ skill: skillRef, error: message });
    }
  }

  printSummary(skills.length, successCount, failureCount, errors);
}

async function pushSkillsParallel(skills, concurrency) {
  let successCount = 0;
  let failureCount = 0;
  const errors = [];

  await runWithConcurrency(skills, concurrency, async (skill) => {
    const skillRef = `${skill.ref}@${skill.manifest.version}`;

    if (isDryRun) {
      log(`✓ ${skillRef} (dry-run)`, colors.dim);
      successCount++;
      return;
    }

    try {
      const result = await publishSkill(skill.path);
      if (result.success) {
        log(`✓ ${skillRef}`, colors.green);
        successCount++;
      } else {
        log(`✗ ${skillRef}`, colors.red);
        log(`  ${result.message}`, colors.red);
        failureCount++;
        errors.push({ skill: skillRef, error: result.message });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log(`✗ ${skillRef}`, colors.red);
      log(`  ${message}`, colors.red);
      failureCount++;
      errors.push({ skill: skillRef, error: message });
    }
  });

  printSummary(skills.length, successCount, failureCount, errors);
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
    log(`  - ${skill.ref}@${skill.manifest.version}`);
  }
  console.log("");

  if (isDryRun) {
    log(`[DRY RUN MODE] Will not actually push any skills`, colors.yellow);
    console.log("");
  }

  // Push skills
  const rawParallel = readOption("parallel");
  const requestedParallel = parseConcurrency(rawParallel);
  if (rawParallel !== undefined && requestedParallel === null) {
    log(`Invalid --parallel value "${rawParallel}", falling back to concurrency=1`, colors.yellow);
  }
  const maxParallel = requestedParallel ?? 1;

  log(`Pushing with concurrency=${maxParallel}...`, colors.blue);
  if (maxParallel === 1) {
    await pushSkillsSequential(skills);
  } else {
    await pushSkillsParallel(skills, maxParallel);
  }
}

main().catch((err) => {
  log(`Fatal error: ${err.message}`, colors.red);
  process.exit(1);
});

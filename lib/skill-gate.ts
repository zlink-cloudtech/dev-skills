/**
 * Deterministic skill-authoring gates, in TypeScript.
 *
 * Mirrors the rules enforced by the bundled helpers in
 * `skills/zlink-cloudtech/skill-creator/scripts/`:
 *
 * - `validateSkill*`  — equivalent of `quick_validate.py`: the strict gate applied
 *   when authoring or packaging a skill. It only accepts the canonical layout
 *   (`name`, `description`, `license` at the top level, everything else under
 *   `metadata`) and rejects legacy flat manifests.
 * - `checkMetadata*` — equivalent of `check_metadata.py`: the metadata gate that
 *   reports missing/invalid required fields, plus migration suggestions.
 *
 * The Python scripts remain the copy that ships with the skill, so external
 * authors need nothing but an interpreter. This module exists so the repository
 * test suite does not require Python at all; `tests/skill-creator.test.ts`
 * runs a parity check against the Python helpers whenever an interpreter is
 * available.
 *
 * Parsing uses `js-yaml` (the same parser the CLI and registry use), so the gate
 * follows YAML 1.2 scalar rules: `draft: no` is the string "no", not `false`.
 */

import fs from "node:fs";
import path from "node:path";

import yaml from "js-yaml";

export interface SkillGateResult {
  ok: boolean;
  /** Single-line verdict, mirroring `quick_validate.py` output. */
  message: string;
}

export interface MetadataGateResult {
  ok: boolean;
  /** Resolved path of the SKILL.md the gate inspected. */
  skillMdPath: string;
  issues: string[];
  suggestions: string[];
}

/** Only these keys may sit at the top level of the frontmatter. */
const ALLOWED_TOP_LEVEL = new Set(["name", "description", "license", "metadata"]);

const TOP_LEVEL_REQUIRED: Record<string, string> = {
  name: "plain skill slug, not organization/name",
  description: "trigger conditions only",
  license: "license string required by the manifest",
};

const METADATA_REQUIRED: Record<string, string> = {
  organization: "owning namespace or organization",
  author: "author or maintainer attribution",
  version: "semver for the skill release",
  homepage: "absolute http(s) URL for the skill or its project",
};

const TOP_LEVEL_ONLY = ["name", "description", "license"];

const SUGGESTIONS: Record<string, string> = {
  name: "name: my-skill",
  description: "description: Use when ...",
  license: "license: MIT",
  organization: "metadata:\n  organization: my-org",
  author: "metadata:\n  author: maintainer-name",
  version: 'metadata:\n  version: "1.0.0"',
  homepage: "metadata:\n  homepage: https://github.com/owning-org/skill-name",
};

const NAME_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const ORG_RE = /^[a-z0-9_-]+$/;
const AUTHOR_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]*(?:\([A-Za-z0-9_-]+\))?$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---/;

const MAX_NAME_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** YAML-flavoured type name for diagnostics, e.g. "mapping" or "list". */
function typeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "list";
  return typeof value === "object" ? "mapping" : typeof value;
}

/** Trimmed string contents, or "" for anything that is not a string. */
function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** True when the value is an absolute http(s) URL. */
function isHttpUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host !== "";
}

type FrontmatterExtraction = { ok: true; text: string } | { ok: false; message: string };

function extractFrontmatter(content: string): FrontmatterExtraction {
  if (!content.startsWith("---")) {
    return { ok: false, message: "No YAML frontmatter found" };
  }

  const match = FRONTMATTER_RE.exec(content);
  if (!match) {
    return { ok: false, message: "Invalid frontmatter format" };
  }

  return { ok: true, text: match[1] };
}

type FrontmatterParse = { ok: true; value: unknown } | { ok: false; message: string };

function parseFrontmatter(frontmatterText: string): FrontmatterParse {
  try {
    return { ok: true, value: yaml.load(frontmatterText) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Invalid YAML in frontmatter: ${reason.split("\n")[0]}` };
  }
}

function loadSkillFrontmatter(
  content: string,
): { ok: true; frontmatter: Record<string, unknown> } | { ok: false; message: string } {
  const extracted = extractFrontmatter(content);
  if (!extracted.ok) return extracted;

  const parsed = parseFrontmatter(extracted.text);
  if (!parsed.ok) return parsed;

  if (!isRecord(parsed.value)) {
    return { ok: false, message: "Frontmatter must be a YAML dictionary" };
  }

  return { ok: true, frontmatter: parsed.value };
}

function fail(message: string): SkillGateResult {
  return { ok: false, message };
}

/**
 * Strict authoring gate — equivalent of `scripts/quick_validate.py`.
 * Returns the first problem found, matching the script's short-circuit order.
 */
export function validateSkillContent(content: string): SkillGateResult {
  const loaded = loadSkillFrontmatter(content);
  if (!loaded.ok) return fail(loaded.message);

  const frontmatter = loaded.frontmatter;

  const unexpected = Object.keys(frontmatter)
    .filter((key) => !ALLOWED_TOP_LEVEL.has(key))
    .sort();
  if (unexpected.length > 0) {
    return fail(
      `Unexpected key(s) at the top level of SKILL.md frontmatter: ${unexpected.join(", ")}. ` +
        "Only name, description, license, and metadata are allowed; move other fields under `metadata:`.",
    );
  }

  for (const key of Object.keys(TOP_LEVEL_REQUIRED)) {
    if (!(key in frontmatter)) return fail(`Missing '${key}' in frontmatter`);
  }

  const metadata = frontmatter.metadata;
  if (metadata === undefined) return fail("Missing 'metadata' in frontmatter");
  if (!isRecord(metadata)) return fail(`Metadata must be a mapping, got ${typeName(metadata)}`);

  for (const key of Object.keys(METADATA_REQUIRED)) {
    if (!(key in metadata)) return fail(`Missing 'metadata.${key}' in frontmatter`);
  }

  const name = frontmatter.name;
  if (typeof name !== "string") return fail(`Name must be a string, got ${typeName(name)}`);
  const trimmedName = name.trim();
  if (trimmedName) {
    if (!NAME_RE.test(trimmedName)) {
      return fail(`Name '${trimmedName}' should be lowercase kebab-case or snake_case`);
    }
    if (trimmedName.startsWith("-") || trimmedName.endsWith("-") || trimmedName.includes("--")) {
      return fail(
        `Name '${trimmedName}' cannot start/end with hyphen or contain consecutive hyphens`,
      );
    }
    if (trimmedName.length > MAX_NAME_LENGTH) {
      return fail(
        `Name is too long (${trimmedName.length} characters). Maximum is ${MAX_NAME_LENGTH} characters.`,
      );
    }
  }

  const organization = metadata.organization;
  if (typeof organization !== "string") {
    return fail(`Organization must be a string, got ${typeName(organization)}`);
  }
  if (!organization.trim()) return fail("Organization cannot be empty when present");
  if (!ORG_RE.test(organization.trim())) {
    return fail(`Organization '${organization.trim()}' must match ^[a-z0-9_-]+$`);
  }

  const version = metadata.version;
  if (typeof version !== "string") {
    return fail(`Version must be a string, got ${typeName(version)}`);
  }
  if (!version.trim()) return fail("Version cannot be empty");
  if (!SEMVER_RE.test(version.trim())) {
    return fail(`Version '${version.trim()}' must be valid semver`);
  }

  const author = metadata.author;
  if (typeof author !== "string") return fail(`Author must be a string, got ${typeName(author)}`);
  if (!author.trim()) return fail("Author cannot be empty");

  const homepage = metadata.homepage;
  if (typeof homepage !== "string") {
    return fail(`Homepage must be a string, got ${typeName(homepage)}`);
  }
  if (!homepage.trim()) return fail("Homepage cannot be empty");
  if (!isHttpUrl(homepage.trim())) {
    return fail(`Homepage '${homepage.trim()}' must be an absolute http(s) URL`);
  }

  const description = frontmatter.description;
  if (typeof description !== "string") {
    return fail(`Description must be a string, got ${typeName(description)}`);
  }
  const trimmedDescription = description.trim();
  if (trimmedDescription) {
    if (trimmedDescription.includes("<") || trimmedDescription.includes(">")) {
      return fail("Description cannot contain angle brackets (< or >)");
    }
    if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
      return fail(
        `Description is too long (${trimmedDescription.length} characters). ` +
          `Maximum is ${MAX_DESCRIPTION_LENGTH} characters.`,
      );
    }
  }

  const license = frontmatter.license;
  if (typeof license !== "string")
    return fail(`License must be a string, got ${typeName(license)}`);
  if (!license.trim()) return fail("License cannot be empty");

  const tags = metadata.tags;
  if (tags !== undefined && tags !== null) {
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string" || tag.trim() === "")) {
      return fail("Tags must be an array of non-empty strings");
    }
  }

  const files = metadata.files;
  if (files !== undefined && files !== null) {
    if (
      !Array.isArray(files) ||
      files.some((file) => typeof file !== "string" || file.trim() === "")
    ) {
      return fail("Files must be an array of non-empty strings");
    }
  }

  const draft = metadata.draft;
  if (draft !== undefined && draft !== null && typeof draft !== "boolean") {
    return fail("Draft must be a boolean");
  }

  return { ok: true, message: "Skill is valid!" };
}

/** Strict authoring gate for a skill directory. */
export function validateSkill(skillDir: string): SkillGateResult {
  const skillMdPath = path.join(skillDir, "SKILL.md");
  if (!fs.existsSync(skillMdPath)) return fail("SKILL.md not found");
  return validateSkillContent(fs.readFileSync(skillMdPath, "utf8"));
}

function resolveSkillMd(target: string): string {
  const resolved = path.resolve(target);
  if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
    return path.join(resolved, "SKILL.md");
  }
  return resolved;
}

interface MetadataFields {
  topLevel: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

function validateMetadataFields({ topLevel, metadata }: MetadataFields): {
  issues: string[];
  suggestions: string[];
} {
  const issues: string[] = [];
  const suggestions: string[] = [];

  for (const [key, description] of Object.entries(TOP_LEVEL_REQUIRED)) {
    if (!text(topLevel[key])) {
      issues.push(`missing \`${key}\`: ${description}`);
      suggestions.push(SUGGESTIONS[key]);
    }
  }

  for (const [key, description] of Object.entries(METADATA_REQUIRED)) {
    if (!text(metadata[key])) {
      issues.push(`missing \`metadata.${key}\`: ${description}`);
      suggestions.push(SUGGESTIONS[key]);
    }
  }

  for (const key of TOP_LEVEL_ONLY) {
    if (key in metadata) {
      issues.push(`\`${key}\` must be top-level, not under \`metadata\``);
      suggestions.push(SUGGESTIONS[key]);
    }
  }

  const legacy = Object.keys(METADATA_REQUIRED).filter((key) => key in topLevel);
  if (legacy.length > 0) {
    const joined = legacy.map((key) => `\`${key}\``).join(", ");
    suggestions.push(`Move legacy top-level ${joined} under \`metadata:\``);
  }

  const name = text(topLevel.name);
  if (name) {
    if (name.includes("/")) {
      issues.push("invalid `name`: use a plain skill slug, not `organization/name`");
      suggestions.push(
        "Keep `name` as `my-skill` and put the namespace in `metadata.organization`",
      );
    } else if (!NAME_RE.test(name)) {
      issues.push("invalid `name`: expected lowercase kebab-case");
      suggestions.push(SUGGESTIONS.name);
    }
  }

  const description = text(topLevel.description);
  if (
    description &&
    (description.includes("<") || description.includes(">") || /TODO/i.test(description))
  ) {
    issues.push("invalid `description`: replace placeholders and avoid angle brackets");
    suggestions.push(SUGGESTIONS.description);
  }

  const organization = text(metadata.organization);
  if (organization && !ORG_RE.test(organization)) {
    issues.push("invalid `metadata.organization`: expected slug characters [a-z0-9_-]");
    suggestions.push(SUGGESTIONS.organization);
  }

  const author = text(metadata.author);
  if (author && !AUTHOR_RE.test(author)) {
    issues.push(
      "invalid `metadata.author`: expected a maintainer name, e.g. `maintainer` or `Name(Github)`",
    );
    suggestions.push(SUGGESTIONS.author);
  }

  const homepage = text(metadata.homepage);
  if (homepage && !isHttpUrl(homepage)) {
    issues.push("invalid `metadata.homepage`: expected an absolute http(s) URL");
    suggestions.push(SUGGESTIONS.homepage);
  }

  const version = text(metadata.version);
  if (version && !SEMVER_RE.test(version)) {
    issues.push("invalid `metadata.version`: expected semver like 1.0.0");
    suggestions.push(SUGGESTIONS.version);
  }

  return { issues, suggestions: [...new Set(suggestions)] };
}

/**
 * Metadata gate — equivalent of `scripts/check_metadata.py`.
 * Accepts a SKILL.md path or a skill directory.
 */
export function checkMetadata(target: string): MetadataGateResult {
  const skillMdPath = resolveSkillMd(target);

  if (!fs.existsSync(skillMdPath)) {
    return {
      ok: false,
      skillMdPath,
      issues: [`SKILL.md not found at ${skillMdPath}`],
      suggestions: [],
    };
  }

  const content = fs.readFileSync(skillMdPath, "utf8");
  const extracted = extractFrontmatter(content);
  if (!extracted.ok) {
    return { ok: false, skillMdPath, issues: [extracted.message], suggestions: [] };
  }

  const parsed = parseFrontmatter(extracted.text);
  if (!parsed.ok) {
    return { ok: false, skillMdPath, issues: [parsed.message], suggestions: [] };
  }

  if (!isRecord(parsed.value)) {
    return { ok: false, skillMdPath, issues: ["Frontmatter must be a mapping"], suggestions: [] };
  }

  const { issues, suggestions } = validateMetadataFields({
    topLevel: parsed.value,
    metadata: isRecord(parsed.value.metadata) ? parsed.value.metadata : {},
  });

  return { ok: issues.length === 0, skillMdPath, issues, suggestions };
}

import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
/** Skill manifest — mirrors SKILL.md frontmatter on disk. */
export interface SkillManifest {
  /** Format: "<skill-name>" */
  name: string;
  /** Optional owner namespace used to derive a qualified skill identifier */
  organization?: string;
  version: string;
  description: string;
  /** Canonical http(s) project homepage. Required for newly published skills. */
  homepage?: string;
  author: string;
  tags: string[];
  license: string;
  /** Optional explicit file list for packaging */
  files?: string[];
  /** When true, the skill is a draft and will not be published without confirmation */
  draft?: boolean;
}

/**
 * Parser for SKILL.md frontmatter.
 *
 * Kept in step with `cli/src/lib/skill-frontmatter.ts` in the agent-skills repository
 * (the implementation the registry and the CLI publish/install path use), so the
 * gates below validate skills exactly the way the publishing pipeline will.
 */

/**
 * Parse YAML frontmatter from a markdown string.
 * Parse the YAML frontmatter used in SKILL.md files.
 */
function parseYamlFrontmatter(content: string): [Record<string, unknown>, string] {
  const frontmatter: Record<string, unknown> = {};
  let body = content;

  if (!content.startsWith("---")) {
    return [frontmatter, body];
  }

  // Find the closing ---
  const endMatch = content.slice(3).match(/\r?\n---(?:\s*\r?\n|$)/);
  if (!endMatch) {
    return [frontmatter, body];
  }

  const endIndex = 3 + endMatch.index!;
  const yamlContent = content.slice(3, endIndex);
  body = content.slice(endIndex + endMatch[0].length);

  try {
    const parsed = yaml.load(yamlContent, { schema: yaml.JSON_SCHEMA });
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return [parsed as Record<string, unknown>, body];
    }
  } catch {
    throw new Error("SKILL.md does not contain valid YAML frontmatter");
  }

  return [frontmatter, body];
}

/** Skill name format: lowercase alphanumeric, hyphens, underscores */
const NAME_REGEX = /^[a-z0-9_-]+$/;
const ORGANIZATION_REGEX = /^[a-z0-9_-]+$/;

/** Loose semver check: major.minor.patch with optional pre-release/build metadata */
const SEMVER_LOOSE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** Fields that must remain at the top level of the frontmatter. */
const TOP_LEVEL_ONLY_FIELDS = ["name", "description", "license"] as const;

/** Fields that live under `metadata` in the canonical nested format. */
const METADATA_FIELDS = [
  "organization",
  "author",
  "version",
  "tags",
  "homepage",
  "files",
  "draft",
] as const;

type Frontmatter = Record<string, unknown>;

function isValidSemver(version: string): boolean {
  return SEMVER_LOOSE.test(version);
}

/** Homepage must be an absolute http(s) URL. */
function isValidHomepage(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname !== "";
  } catch {
    return false;
  }
}

/**
 * Normalize the SKILL.md `metadata` block into a plain record.
 *
 * The canonical form is a mapping. For compatibility with hand-written manifests
 * that use a YAML sequence of single-key mappings, entries are merged (a later
 * key wins over an earlier one).
 */
export function normalizeMetadata(raw: unknown): Frontmatter {
  if (raw == null) {
    return {};
  }

  if (Array.isArray(raw)) {
    const merged: Frontmatter = {};
    for (const entry of raw) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        throw new Error("SKILL.md metadata entries must be single-key mappings");
      }
      const keys = Object.keys(entry as Frontmatter);
      if (keys.length !== 1) {
        throw new Error("SKILL.md metadata entries must be single-key mappings");
      }
      merged[keys[0]] = (entry as Frontmatter)[keys[0]];
    }
    return merged;
  }

  if (typeof raw === "object") {
    return raw as Frontmatter;
  }

  throw new Error("SKILL.md metadata must be a mapping");
}

/** Read a field from `metadata`, falling back to legacy top-level frontmatter. */
function pick(frontmatter: Frontmatter, metadata: Frontmatter, field: string): unknown {
  return metadata[field] ?? frontmatter[field];
}

/** True when a manifest still places metadata fields at the top level. */
export function detectLegacyFrontmatter(frontmatter: Frontmatter): boolean {
  return METADATA_FIELDS.some((field) => frontmatter[field] !== undefined);
}

/**
 * Set the draft flag where the document actually keeps it, preserving the
 * document's layout (nested files keep `metadata.draft`, legacy files keep
 * the top-level `draft`).
 */
export function setDraftFlag(frontmatter: Frontmatter, value: boolean): void {
  if (frontmatter.metadata == null) {
    frontmatter.draft = value;
    return;
  }

  const metadata = normalizeMetadata(frontmatter.metadata);
  metadata.draft = value;
  frontmatter.metadata = metadata;
  delete frontmatter.draft;
}

/**
 * Read a SKILL.md file and parse its YAML frontmatter into a SkillManifest.
 *
 * Canonical frontmatter layout:
 *
 * ```yaml
 * ---
 * name: skill-name
 * description: ...
 * license: MIT
 * metadata:
 *   organization: owning-org
 *   author: maintainer
 *   version: "1.0.0"
 *   homepage: https://...
 *   tags: []
 *   files: []
 *   draft: false
 * ---
 * ```
 *
 * Legacy manifests that keep `organization`, `author`, `version`, `tags`,
 * `homepage`, `files`, or `draft` at the top level are still accepted; nested
 * values take precedence field by field.
 *
 * Validation rules:
 * - name (required, top level): "<skill-name>"
 * - organization (optional, metadata): "<organization>"
 * - version (required, metadata): semver string
 * - description (required, top level): string
 * - author (required, metadata): string
 * - license (required, top level): string
 * - homepage (required for publish, metadata): absolute http(s) URL
 * - tags/files (optional, metadata): string[] — also reads metadata.hermes.tags
 * - draft (optional, metadata): boolean
 *
 * @param skillDir  Directory containing SKILL.md
 * @returns Parsed SkillManifest
 * @throws If SKILL.md is missing, has invalid frontmatter, or missing required fields
 */
export async function readSkillManifest(skillDir: string): Promise<SkillManifest> {
  const skillMdPath = path.join(skillDir, "SKILL.md");

  let raw: string;
  try {
    raw = await fs.promises.readFile(skillMdPath, "utf8");
  } catch {
    throw new Error(`Cannot read SKILL.md in ${skillDir}`);
  }

  const [frontmatter] = parseYamlFrontmatter(raw);
  if (Object.keys(frontmatter).length === 0) {
    throw new Error("SKILL.md does not contain valid YAML frontmatter");
  }

  const metadata = normalizeMetadata(frontmatter.metadata);

  for (const field of TOP_LEVEL_ONLY_FIELDS) {
    if (metadata[field] !== undefined) {
      throw new Error(`SKILL.md field "${field}" must be top-level, not under metadata`);
    }
  }

  // Required fields that stay at the top level
  const name = frontmatter.name as string | undefined;
  const description = frontmatter.description as string | undefined;
  const license = frontmatter.license as string | undefined;

  // Fields stored under `metadata` (with legacy top-level fallback)
  const organization = pick(frontmatter, metadata, "organization") as string | undefined;
  const version = pick(frontmatter, metadata, "version") as string | undefined;
  const author = pick(frontmatter, metadata, "author") as string | undefined;
  const homepage = pick(frontmatter, metadata, "homepage") as string | undefined;
  const files = pick(frontmatter, metadata, "files");
  const draft = pick(frontmatter, metadata, "draft") as boolean | undefined;

  // tags: metadata.tags, then legacy top-level tags, then metadata.hermes.tags
  let tags: unknown = pick(frontmatter, metadata, "tags");
  if (tags == null && typeof metadata.hermes === "object" && metadata.hermes !== null) {
    const hermes = metadata.hermes as Frontmatter;
    tags = hermes.tags;
  }

  // Validate required fields
  const required: { field: keyof SkillManifest; label: string }[] = [
    { field: "name", label: "name" },
    { field: "version", label: "version" },
    { field: "description", label: "description" },
    { field: "author", label: "author" },
    { field: "license", label: "license" },
  ];

  for (const { field, label } of required) {
    const value = (frontmatter as Record<string, unknown>)[field] ?? metadata[field];
    const isMissingDescription = field === "description" && typeof value !== "string";
    const isMissingRequiredText =
      field !== "description" && (typeof value !== "string" || value.trim() === "");
    if (isMissingDescription || isMissingRequiredText) {
      throw new Error(`SKILL.md frontmatter is missing required field: ${label}`);
    }
  }

  // Validate name format
  if (typeof name !== "string" || !NAME_REGEX.test(name)) {
    throw new Error(`SKILL.md name "${String(name)}" must match ^[a-z0-9_-]+$`);
  }

  if (
    organization != null &&
    (typeof organization !== "string" || !ORGANIZATION_REGEX.test(organization))
  ) {
    throw new Error(`SKILL.md organization "${String(organization)}" must match ^[a-z0-9_-]+$`);
  }

  if (
    homepage != null &&
    (typeof homepage !== "string" || homepage.trim() === "" || !isValidHomepage(homepage))
  ) {
    throw new Error(`SKILL.md homepage "${String(homepage)}" must be a valid http(s) URL`);
  }

  if (
    tags != null &&
    (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string" || tag.trim() === ""))
  ) {
    throw new Error("SKILL.md tags must be an array of strings");
  }

  if (
    files != null &&
    (!Array.isArray(files) || files.some((file) => typeof file !== "string" || file.trim() === ""))
  ) {
    throw new Error("SKILL.md files must be an array of strings");
  }

  if (draft != null && typeof draft !== "boolean") {
    throw new Error("SKILL.md draft must be a boolean");
  }

  // Validate semver
  if (typeof version !== "string" || !isValidSemver(version)) {
    throw new Error(`SKILL.md version "${String(version)}" is not valid semver`);
  }

  return {
    name,
    organization: typeof organization === "string" ? organization : undefined,
    version,
    description,
    homepage: typeof homepage === "string" ? homepage : undefined,
    author,
    tags: Array.isArray(tags) ? tags : [],
    license,
    files: Array.isArray(files) ? files : undefined,
    draft,
  } as SkillManifest;
}

/**
 * Check if a directory contains a valid SKILL.md with parseable frontmatter.
 * Returns the parsed manifest or null if invalid.
 */
export async function tryReadSkillManifest(skillDir: string): Promise<SkillManifest | null> {
  try {
    return await readSkillManifest(skillDir);
  } catch {
    return null;
  }
}

/**
 * Parse SKILL.md content into frontmatter and body.
 * Exported for use in publish command to rewrite draft status.
 */
export function parseSkillMd(content: string): {
  frontmatter: Record<string, unknown>;
  body: string;
} {
  const [fm, body] = parseYamlFrontmatter(content);
  return { frontmatter: fm, body };
}

/**
 * Render frontmatter and body back into SKILL.md format.
 */
export function renderSkillMd(frontmatter: Record<string, unknown>, body: string): string {
  return `---\n${yaml.dump(frontmatter, { lineWidth: -1 }).trimEnd()}\n---\n${body}`;
}

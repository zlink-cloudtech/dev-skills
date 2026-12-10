import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readSkillManifest } from "../lib/skill-frontmatter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

/**
 * Only git-tracked skills are managed and published by this repository, so git
 * is the source of truth here: untracked third-party vendor copies (or a
 * checked-out submodule) under `skills/` are not owned by this repo and must not
 * be validated or published from it.
 */
function getPublishedSkillDirs(): string[] {
  let listedFiles: string;

  try {
    listedFiles = execFileSync("git", ["ls-files", "-z", "--", "skills"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Unable to enumerate published skills: this test requires a git working tree at ${REPO_ROOT}. ` +
        `Tracked files under "skills" could not be listed (${reason}).`,
    );
  }

  return listedFiles
    .split("\0")
    .filter((filePath) => filePath.endsWith("/SKILL.md"))
    .map((filePath) => path.dirname(path.join(REPO_ROOT, filePath)));
}

describe("published skills", () => {
  it("parse from SKILL.md without legacy skill.json files", async () => {
    const skillDirs = getPublishedSkillDirs();

    expect(skillDirs.length).toBeGreaterThan(0);

    for (const skillDir of skillDirs) {
      await expect(readSkillManifest(skillDir)).resolves.toMatchObject({
        name: expect.any(String),
        description: expect.any(String),
        license: expect.any(String),
      });

      expect(fs.existsSync(path.join(skillDir, "skill.json"))).toBe(false);
    }
  });
});

#!/usr/bin/env python3
"""Basic metadata gate for SKILL.md frontmatter.

Usage:
    check_metadata.py <path-to-SKILL.md-or-skill-dir>

Canonical layout: `name`, `description`, and `license` live at the top level;
everything else lives under `metadata`. Legacy flat manifests are still reported
with a migration suggestion.

This script performs lightweight, deterministic checks for required frontmatter
fields and prints explicit missing items plus optional suggestions.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import urlparse


TOP_LEVEL_REQUIRED = {
    "name": "plain skill slug, not organization/name",
    "description": "trigger conditions only",
    "license": "license string required by the manifest",
}

METADATA_REQUIRED = {
    "organization": "owning namespace or organization",
    "author": "author or maintainer attribution",
    "version": "semver for the skill release",
    "homepage": "absolute http(s) URL for the skill or its project",
}

SUGGESTIONS = {
    "name": "name: my-skill",
    "description": "description: Use when ...",
    "license": "license: MIT",
    "organization": "metadata:\n  organization: my-org",
    "author": "metadata:\n  author: maintainer-name",
    "version": 'metadata:\n  version: "1.0.0"',
    "homepage": "metadata:\n  homepage: https://github.com/owning-org/skill-name",
}

TOP_LEVEL_ONLY = ("name", "description", "license")

NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ORG_RE = re.compile(r"^[a-z0-9_-]+$")
AUTHOR_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._-]*(?:\([A-Za-z0-9_-]+\))?$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$")


def resolve_skill_md(path_str: str) -> Path:
    candidate = Path(path_str).expanduser().resolve()
    if candidate.is_dir():
        candidate = candidate / "SKILL.md"
    return candidate


def extract_frontmatter(content: str) -> str:
    match = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n", content, re.DOTALL)
    if not match:
        raise ValueError("No YAML frontmatter found at the top of SKILL.md")
    return match.group(1)


def unquote(value: str) -> str:
    value = value.strip()
    if value.startswith(("'", '"')) and value.endswith(("'", '"')) and len(value) >= 2:
        return value[1:-1]
    return value


def parse_frontmatter_fields(
    frontmatter_text: str,
) -> tuple[dict[str, str], dict[str, str]]:
    """Return (top_level_fields, metadata_fields) as flat scalar maps.

    Only scalar `key: value` entries are collected. Deeper nesting (for example
    `metadata.hermes.tags`) and sequence items are ignored on purpose: the gate
    only validates the required scalar metadata.
    """
    top_level: dict[str, str] = {}
    metadata: dict[str, str] = {}
    in_metadata = False

    for raw_line in frontmatter_text.splitlines():
        if not raw_line.strip():
            continue

        indent = len(raw_line) - len(raw_line.lstrip(" "))
        stripped = raw_line.strip()

        if indent == 0:
            in_metadata = False
            if ":" not in stripped:
                continue
            key, value = stripped.split(":", 1)
            key = key.strip()
            if not key:
                continue
            if key == "metadata":
                in_metadata = True
                continue
            top_level[key] = unquote(value)
            continue

        if in_metadata and indent == 2 and ":" in stripped and not stripped.startswith("- "):
            key, value = stripped.split(":", 1)
            key = key.strip()
            if key:
                metadata[key] = unquote(value)

    return top_level, metadata


def validate_fields(
    top_level: dict[str, str], metadata: dict[str, str]
) -> tuple[list[str], list[str]]:
    issues: list[str] = []
    suggestions: list[str] = []

    for key, description in TOP_LEVEL_REQUIRED.items():
        value = top_level.get(key, "").strip()
        if not value:
            issues.append(f"missing `{key}`: {description}")
            suggestions.append(SUGGESTIONS[key])

    for key, description in METADATA_REQUIRED.items():
        value = metadata.get(key, "").strip()
        if not value:
            issues.append(f"missing `metadata.{key}`: {description}")
            suggestions.append(SUGGESTIONS[key])

    for key in TOP_LEVEL_ONLY:
        if key in metadata:
            issues.append(f"`{key}` must be top-level, not under `metadata`")
            suggestions.append(SUGGESTIONS[key])

    legacy = [key for key in METADATA_REQUIRED if key in top_level]
    if legacy:
        joined = ", ".join(f"`{key}`" for key in legacy)
        suggestions.append(f"Move legacy top-level {joined} under `metadata:`")

    name = top_level.get("name", "").strip()
    if name:
        if "/" in name:
            issues.append("invalid `name`: use a plain skill slug, not `organization/name`")
            suggestions.append("Keep `name` as `my-skill` and put the namespace in `metadata.organization`")
        elif not NAME_RE.match(name):
            issues.append("invalid `name`: expected lowercase kebab-case")
            suggestions.append(SUGGESTIONS["name"])

    description = top_level.get("description", "").strip()
    if description and ("<" in description or ">" in description or "TODO" in description.upper()):
        issues.append("invalid `description`: replace placeholders and avoid angle brackets")
        suggestions.append(SUGGESTIONS["description"])

    organization = metadata.get("organization", "").strip()
    if organization and not ORG_RE.match(organization):
        issues.append("invalid `metadata.organization`: expected slug characters [a-z0-9_-]")
        suggestions.append(SUGGESTIONS["organization"])

    author = metadata.get("author", "").strip()
    if author and not AUTHOR_RE.match(author):
        issues.append(
            "invalid `metadata.author`: expected a maintainer name, e.g. `maintainer` or `Name(Github)`"
        )
        suggestions.append(SUGGESTIONS["author"])

    homepage = metadata.get("homepage", "").strip()
    if homepage:
        parsed_homepage = urlparse(homepage)
        if parsed_homepage.scheme not in ("http", "https") or not parsed_homepage.netloc:
            issues.append("invalid `metadata.homepage`: expected an absolute http(s) URL")
            suggestions.append(SUGGESTIONS["homepage"])

    version = metadata.get("version", "").strip()
    if version and not SEMVER_RE.match(version):
        issues.append("invalid `metadata.version`: expected semver like 1.0.0")
        suggestions.append(SUGGESTIONS["version"])

    return issues, list(dict.fromkeys(suggestions))


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: check_metadata.py <path-to-SKILL.md-or-skill-dir>")
        return 1

    skill_md = resolve_skill_md(sys.argv[1])
    if not skill_md.exists():
        print(f"Metadata gate failed: SKILL.md not found at {skill_md}")
        return 1

    try:
        content = skill_md.read_text(encoding="utf-8")
        frontmatter = extract_frontmatter(content)
    except ValueError as exc:
        print(f"Metadata gate failed: {exc}")
        return 1

    top_level, metadata = parse_frontmatter_fields(frontmatter)
    issues, suggestions = validate_fields(top_level, metadata)

    if issues:
        print("Metadata gate: FAIL")
        print("Missing or invalid metadata:")
        for issue in issues:
            print(f"- {issue}")
        if suggestions:
            print("Suggestions:")
            for suggestion in suggestions:
                print(f"- {suggestion}")
        return 1

    print("Metadata gate: PASS")
    print(f"Validated required metadata for {skill_md}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

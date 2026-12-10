#!/usr/bin/env python3
"""
Quick validation script for skills - minimal version

Canonical SKILL.md layout: `name`, `description`, and `license` stay at the top
level; `organization`, `author`, `version`, `homepage`, `tags`, `files`, and
`draft` live under `metadata`.
"""

import sys
import re
from pathlib import Path
from urllib.parse import urlparse


NAME_RE = re.compile(r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$")
ORG_RE = re.compile(r"^[a-z0-9_-]+$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$")

ALLOWED_TOP_LEVEL = {'name', 'description', 'license', 'metadata'}
REQUIRED_TOP_LEVEL = ('name', 'description', 'license')
REQUIRED_METADATA = ('organization', 'author', 'version', 'homepage')

# ---------------------------------------------------------------------------
# Minimal YAML frontmatter parser (standard library only)
#
# Frontmatter is a small, regular subset of YAML, so it is parsed here instead
# of requiring PyYAML: the gate has to run on bare runners, containers, and
# developer machines with nothing installed. Supported shapes are mappings,
# block and flow sequences, quoted and plain scalars, booleans, numbers, null,
# block scalars (| and >) and comments. Anchors, tags, multi-document input and
# multi-line plain scalars are intentionally not supported.
# ---------------------------------------------------------------------------

NULL_TOKENS = {'null', '~'}
TRUE_TOKENS = {'true', 'yes', 'on'}
FALSE_TOKENS = {'false', 'no', 'off'}

DOUBLE_QUOTE_ESCAPES = {
    'n': '\n',
    't': '\t',
    'r': '\r',
    '"': '"',
    '\\': '\\',
    '/': '/',
}


class FrontmatterError(ValueError):
    """Raised when the frontmatter block cannot be parsed."""


def find_comment_start(text):
    """Index of a trailing comment marker outside quotes, or -1."""
    in_single = False
    in_double = False
    for index, char in enumerate(text):
        if char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double
        elif char == '#' and not in_single and not in_double:
            if index == 0 or text[index - 1] in ' \t':
                return index
    return -1


def strip_comment(text):
    marker = find_comment_start(text)
    return (text if marker < 0 else text[:marker]).rstrip()


def split_flow_items(text):
    """Split the inside of a flow collection on top-level commas."""
    items = []
    current = []
    depth = 0
    in_single = False
    in_double = False
    for char in text:
        if char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double
        elif not in_single and not in_double:
            if char in '[{':
                depth += 1
            elif char in ']}':
                depth -= 1
            elif char == ',' and depth == 0:
                items.append(''.join(current))
                current = []
                continue
        current.append(char)
    remainder = ''.join(current)
    if remainder.strip():
        items.append(remainder)
    return items


def parse_quoted(text):
    """Parse a single- or double-quoted scalar."""
    if text[0] == "'":
        return text[1:-1].replace("''", "'")
    body = text[1:-1]
    out = []
    index = 0
    while index < len(body):
        char = body[index]
        if char == '\\' and index + 1 < len(body):
            index += 1
            out.append(DOUBLE_QUOTE_ESCAPES.get(body[index], body[index]))
        else:
            out.append(char)
        index += 1
    return ''.join(out)


def parse_scalar(text):
    """Parse a one-line scalar value."""
    value = strip_comment(text).strip()
    if not value:
        return None
    if len(value) >= 2 and value[0] in '"\'' and value[-1] == value[0]:
        return parse_quoted(value)
    if value.startswith('[') and value.endswith(']'):
        return [parse_scalar(item) for item in split_flow_items(value[1:-1])]
    if value.startswith('{') and value.endswith('}'):
        mapping = {}
        for item in split_flow_items(value[1:-1]):
            if ':' not in item:
                raise FrontmatterError(f"invalid flow mapping entry: {item.strip()!r}")
            key, item_value = item.split(':', 1)
            mapping[str(parse_scalar(key))] = parse_scalar(item_value)
        return mapping
    lowered = value.lower()
    if lowered in NULL_TOKENS:
        return None
    if lowered in TRUE_TOKENS:
        return True
    if lowered in FALSE_TOKENS:
        return False
    if re.fullmatch(r'[-+]?\d+', value):
        return int(value)
    if re.fullmatch(r'[-+]?(?:\d+\.\d*|\.\d+)(?:[eE][-+]?\d+)?', value):
        return float(value)
    return value


class FrontmatterParser:
    """Indentation-driven parser for one frontmatter block."""

    def __init__(self, text):
        normalized = text.replace('\r\n', '\n').replace('\r', '\n')
        self.lines = normalized.split('\n')
        self.index = 0

    # -- helpers ---------------------------------------------------------
    def indentation(self, line):
        stripped = line.lstrip(' ')
        indent = len(line) - len(stripped)
        if stripped.startswith('\t') or (indent and '\t' in line[:indent + 1]):
            raise FrontmatterError("tabs are not allowed for indentation")
        return indent

    def peek(self):
        while self.index < len(self.lines):
            line = self.lines[self.index]
            stripped = line.strip()
            if not stripped or stripped.startswith('#'):
                self.index += 1
                continue
            return self.indentation(line), stripped
        return None

    @staticmethod
    def is_sequence_item(stripped):
        return stripped == '-' or stripped.startswith('- ')

    @staticmethod
    def looks_like_mapping_item(text):
        if text[0] in '"\'':
            return False
        return re.match(r'^[^:\s][^:]*:(\s|$)', text) is not None

    # -- grammar ---------------------------------------------------------
    def parse(self):
        peeked = self.peek()
        if peeked is None:
            return {}
        indent, stripped = peeked
        if indent:
            raise FrontmatterError(f"unexpected indentation at {stripped!r}")
        if self.is_sequence_item(stripped):
            raise FrontmatterError("frontmatter must be a mapping, got a sequence")
        return self.parse_mapping(indent)

    def parse_mapping(self, indent):
        mapping = {}
        while True:
            peeked = self.peek()
            if peeked is None:
                break
            current, stripped = peeked
            if current < indent:
                break
            if current > indent:
                raise FrontmatterError(f"unexpected indentation at {stripped!r}")
            if self.is_sequence_item(stripped):
                break
            if ':' not in stripped:
                raise FrontmatterError(f"expected 'key: value', got {stripped!r}")
            key_text, rest = stripped.split(':', 1)
            key = parse_scalar(key_text)
            if isinstance(key, (list, dict)) or key is None:
                raise FrontmatterError(f"invalid key {key_text.strip()!r}")
            self.index += 1
            mapping[str(key)] = self.parse_value(indent, rest)
        return mapping

    def parse_value(self, indent, rest):
        text = strip_comment(rest).strip()
        if text.startswith(('|', '>')):
            return self.parse_block_scalar(indent, text)
        if text:
            return parse_scalar(text)
        peeked = self.peek()
        if peeked is None or peeked[0] <= indent:
            return None
        child_indent, stripped = peeked
        if self.is_sequence_item(stripped):
            return self.parse_sequence(child_indent)
        return self.parse_mapping(child_indent)

    def parse_sequence(self, indent):
        items = []
        while True:
            peeked = self.peek()
            if peeked is None:
                break
            current, stripped = peeked
            if current != indent or not self.is_sequence_item(stripped):
                if current > indent:
                    raise FrontmatterError(f"unexpected indentation at {stripped!r}")
                break
            self.index += 1
            item_text = strip_comment(stripped[1:].strip())
            if not item_text:
                peeked = self.peek()
                if peeked is not None and peeked[0] > indent:
                    items.append(self.parse_mapping(peeked[0]))
                else:
                    items.append(None)
                continue
            if self.looks_like_mapping_item(item_text):
                key_text, rest = item_text.split(':', 1)
                item_map = {str(parse_scalar(key_text)): self.parse_value(indent, rest)}
                peeked = self.peek()
                if peeked is not None and peeked[0] > indent:
                    item_map.update(self.parse_mapping(peeked[0]))
                items.append(item_map)
                continue
            items.append(parse_scalar(item_text))
        return items

    def parse_block_scalar(self, indent, indicator):
        style = indicator[0]
        chomp = indicator[1:2]
        collected = []
        block_indent = None
        while self.index < len(self.lines):
            line = self.lines[self.index]
            if not line.strip():
                collected.append('')
                self.index += 1
                continue
            current = self.indentation(line)
            if current <= indent:
                break
            if block_indent is None:
                block_indent = current
            collected.append(line[block_indent:] if len(line) > block_indent else '')
            self.index += 1
        if style == '>':
            folded = []
            for line in collected:
                if not line:
                    folded.append('\n')
                elif folded and not folded[-1].endswith('\n'):
                    folded.append(' ' + line)
                else:
                    folded.append(line)
            text = ''.join(folded)
        else:
            text = '\n'.join(collected)
        text = text.rstrip('\n')
        if not text.strip():
            return ''
        if chomp == '-':
            return text
        if chomp == '+':
            return text + '\n'
        return text + '\n'


def parse_frontmatter(text):
    """Parse a SKILL.md frontmatter block into a dictionary."""
    return FrontmatterParser(text).parse()


def validate_skill(skill_path):
    """Basic validation of a skill"""
    skill_path = Path(skill_path)

    # Check SKILL.md exists
    skill_md = skill_path / 'SKILL.md'
    if not skill_md.exists():
        return False, "SKILL.md not found"

    # Read and validate frontmatter
    content = skill_md.read_text()
    if not content.startswith('---'):
        return False, "No YAML frontmatter found"

    # Extract frontmatter
    match = re.match(r'^---\r?\n(.*?)\r?\n---', content, re.DOTALL)
    if not match:
        return False, "Invalid frontmatter format"

    frontmatter_text = match.group(1)

    # Parse YAML frontmatter with the bundled stdlib-only parser
    try:
        frontmatter = parse_frontmatter(frontmatter_text)
        if not isinstance(frontmatter, dict):
            return False, "Frontmatter must be a YAML dictionary"
    except FrontmatterError as e:
        return False, f"Invalid YAML in frontmatter: {e}"

    # Only name, description, license, and metadata may sit at the top level.
    unexpected_keys = set(frontmatter.keys()) - ALLOWED_TOP_LEVEL
    if unexpected_keys:
        return False, (
            f"Unexpected key(s) at the top level of SKILL.md frontmatter: "
            f"{', '.join(sorted(unexpected_keys))}. Only name, description, license, and "
            f"metadata are allowed; move other fields under `metadata:`."
        )

    for key in REQUIRED_TOP_LEVEL:
        if key not in frontmatter:
            return False, f"Missing '{key}' in frontmatter"

    metadata = frontmatter.get('metadata')
    if metadata is None:
        return False, "Missing 'metadata' in frontmatter"
    if not isinstance(metadata, dict):
        return False, f"Metadata must be a mapping, got {type(metadata).__name__}"

    for key in REQUIRED_METADATA:
        if key not in metadata:
            return False, f"Missing 'metadata.{key}' in frontmatter"

    # Extract name for validation
    name = frontmatter.get('name', '')
    if not isinstance(name, str):
        return False, f"Name must be a string, got {type(name).__name__}"
    name = name.strip()
    if name:
        # Check naming convention (hyphen-case: lowercase with hyphens)
        if not NAME_RE.match(name):
            return False, f"Name '{name}' should be lowercase kebab-case or snake_case"
        if name.startswith('-') or name.endswith('-') or '--' in name:
            return False, f"Name '{name}' cannot start/end with hyphen or contain consecutive hyphens"
        # Check name length (max 64 characters per spec)
        if len(name) > 64:
            return False, f"Name is too long ({len(name)} characters). Maximum is 64 characters."

    organization = metadata.get('organization')
    if not isinstance(organization, str):
        return False, f"Organization must be a string, got {type(organization).__name__}"
    organization = organization.strip()
    if not organization:
        return False, "Organization cannot be empty when present"
    if not ORG_RE.match(organization):
        return False, f"Organization '{organization}' must match ^[a-z0-9_-]+$"

    version = metadata.get('version', '')
    if not isinstance(version, str):
        return False, f"Version must be a string, got {type(version).__name__}"
    version = version.strip()
    if not version:
        return False, "Version cannot be empty"
    if not SEMVER_RE.match(version):
        return False, f"Version '{version}' must be valid semver"

    author = metadata.get('author', '')
    if not isinstance(author, str):
        return False, f"Author must be a string, got {type(author).__name__}"
    if not author.strip():
        return False, "Author cannot be empty"

    homepage = metadata.get('homepage', '')
    if not isinstance(homepage, str):
        return False, f"Homepage must be a string, got {type(homepage).__name__}"
    homepage = homepage.strip()
    if not homepage:
        return False, "Homepage cannot be empty"
    parsed_homepage = urlparse(homepage)
    if parsed_homepage.scheme not in ('http', 'https') or not parsed_homepage.netloc:
        return False, f"Homepage '{homepage}' must be an absolute http(s) URL"

    # Extract and validate description
    description = frontmatter.get('description', '')
    if not isinstance(description, str):
        return False, f"Description must be a string, got {type(description).__name__}"
    description = description.strip()
    if description:
        # Check for angle brackets
        if '<' in description or '>' in description:
            return False, "Description cannot contain angle brackets (< or >)"
        # Check description length (max 1024 characters per spec)
        if len(description) > 1024:
            return False, f"Description is too long ({len(description)} characters). Maximum is 1024 characters."

    license_name = frontmatter.get('license', '')
    if not isinstance(license_name, str):
        return False, f"License must be a string, got {type(license_name).__name__}"
    if not license_name.strip():
        return False, "License cannot be empty"

    tags = metadata.get('tags')
    if tags is not None:
        if not isinstance(tags, list) or any(not isinstance(tag, str) or not tag.strip() for tag in tags):
            return False, "Tags must be an array of non-empty strings"

    files = metadata.get('files')
    if files is not None:
        if not isinstance(files, list) or any(not isinstance(file, str) or not file.strip() for file in files):
            return False, "Files must be an array of non-empty strings"

    draft = metadata.get('draft')
    if draft is not None and not isinstance(draft, bool):
        return False, "Draft must be a boolean"

    return True, "Skill is valid!"

if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python quick_validate.py <skill_directory>")
        sys.exit(1)
    
    valid, message = validate_skill(sys.argv[1])
    print(message)
    sys.exit(0 if valid else 1)

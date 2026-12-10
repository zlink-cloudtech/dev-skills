#!/usr/bin/env bash
# scaffold.sh — Generate a Node.js CLI project skeleton from templates.
#
# Usage:
#   scaffold.sh --name <name> --scope <scope> [--output <dir>]
#               [--with-backend] [--with-tests]
#               [--agent <agent>] [--with-completion]
#               [--no-docs]
#
# Arguments:
#   --name <name>         Project name, kebab-case (e.g. "my-tool")
#   --scope <scope>       npm scope with @ (e.g. "@myorg")
#   --output <dir>        Output directory (default: ./<name>)
#   --with-backend        Include Express backend package + full registry config
#   --with-tests          Include Vitest tests package
#   --agent <agent>       Target AI agent: copilot (default), claude, roo
#                         copilot/roo → AGENTS.md; claude → CLAUDE.md
#   --with-completion     Inject shell completion sync rule into agent instruction file
#   --no-docs             Skip docs/ directory generation
#
# Examples:
#   scaffold.sh --name my-tool --scope @myorg
#   scaffold.sh --name my-tool --scope @myorg --output ./my-tool --with-backend --with-tests
#   scaffold.sh --name my-tool --scope @myorg --agent claude --with-completion

set -euo pipefail

# ── Parse arguments ───────────────────────────────────────────────────────────

NAME=""
SCOPE=""
OUTPUT=""
WITH_BACKEND=false
WITH_TESTS=false
AGENT="copilot"
WITH_COMPLETION=false
NO_DOCS=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --name)           NAME="${2:?--name requires a value}"; shift 2 ;;
    --scope)          SCOPE="${2:?--scope requires a value}"; shift 2 ;;
    --output)         OUTPUT="${2:?--output requires a value}"; shift 2 ;;
    --with-backend)   WITH_BACKEND=true; shift ;;
    --with-tests)     WITH_TESTS=true; shift ;;
    --agent)          AGENT="${2:?--agent requires a value}"; shift 2 ;;
    --with-completion) WITH_COMPLETION=true; shift ;;
    --no-docs)        NO_DOCS=true; shift ;;
    -h|--help)
      head -24 "$0" | tail -22
      exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

[[ -z "$NAME" ]]  && { echo "Error: --name is required" >&2; exit 1; }
[[ -z "$SCOPE" ]] && { echo "Error: --scope is required" >&2; exit 1; }
[[ -z "$OUTPUT" ]] && OUTPUT="./$NAME"

# ── Derived variables ─────────────────────────────────────────────────────────

SCOPE_CLEAN="${SCOPE#@}"                        # "myorg"
RC_NAME="${NAME//-/}"                            # "mytool" (no dashes)
ENV_PREFIX="${NAME//-/_}"                        # "my_tool"
ENV_PREFIX="${ENV_PREFIX^^}"                      # "MY_TOOL"
BIN_NAME="$NAME"

# Agent instruction file name
case "$AGENT" in
  claude) AGENT_FILE="CLAUDE.md" ;;
  *)      AGENT_FILE="AGENTS.md" ;;
esac

# Build command: explicit serial order when backend is present
if $WITH_BACKEND; then
  BUILD_CMD="pnpm --filter=backend build && pnpm --filter=cli build"
else
  BUILD_CMD="pnpm --filter=cli build"
fi

# Current date for doc templates
SCAFFOLD_DATE="$(date +%Y-%m-%d)"

# ── Template helper ───────────────────────────────────────────────────────────

TEMPLATE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../assets/templates" && pwd)"

render() {
  # render <template-file> <output-file>
  local src="$1" dst="$2"
  mkdir -p "$(dirname "$dst")"
  sed \
    -e "s|{{NAME}}|${NAME}|g" \
    -e "s|{{SCOPE}}|${SCOPE}|g" \
    -e "s|{{SCOPE_CLEAN}}|${SCOPE_CLEAN}|g" \
    -e "s|{{RC_NAME}}|${RC_NAME}|g" \
    -e "s|{{ENV_PREFIX}}|${ENV_PREFIX}|g" \
    -e "s|{{BIN_NAME}}|${BIN_NAME}|g" \
    -e "s|{{BUILD_CMD}}|${BUILD_CMD}|g" \
    -e "s|{{AGENT_FILE_NAME}}|${AGENT_FILE}|g" \
    -e "s|{{DATE}}|${SCAFFOLD_DATE}|g" \
    "$src" > "$dst"
}

copy() {
  # copy <template-file> <output-file> (no substitution)
  local src="$1" dst="$2"
  mkdir -p "$(dirname "$dst")"
  cp "$src" "$dst"
}

# ── Create root structure ─────────────────────────────────────────────────────

echo "Scaffolding CLI project: $NAME"
mkdir -p "$OUTPUT"

echo "0.1.0" > "$OUTPUT/VERSION"

copy  "$TEMPLATE_DIR/tsconfig.base.json"   "$OUTPUT/tsconfig.base.json"
copy  "$TEMPLATE_DIR/eslint.config.mjs"    "$OUTPUT/eslint.config.mjs"
copy  "$TEMPLATE_DIR/prettierrc.json"      "$OUTPUT/.prettierrc.json"
copy  "$TEMPLATE_DIR/gitignore"            "$OUTPUT/.gitignore"
render "$TEMPLATE_DIR/root-package.json"   "$OUTPUT/package.json"

# ── pnpm workspace ────────────────────────────────────────────────────────────

{
  echo "packages:"
  echo "  - cli"
  $WITH_BACKEND && echo "  - backend"
  $WITH_TESTS   && echo "  - tests"
} > "$OUTPUT/pnpm-workspace.yaml"

# ── CLI package ───────────────────────────────────────────────────────────────

mkdir -p "$OUTPUT/cli/bin" "$OUTPUT/cli/scripts" "$OUTPUT/cli/src/commands" \
         "$OUTPUT/cli/src/lib" "$OUTPUT/cli/src/types"

render "$TEMPLATE_DIR/cli-package.json"      "$OUTPUT/cli/package.json"
copy   "$TEMPLATE_DIR/tsconfig.sub.json"     "$OUTPUT/cli/tsconfig.json"
render "$TEMPLATE_DIR/bin-entry.js"           "$OUTPUT/cli/bin/${BIN_NAME}.js"
render "$TEMPLATE_DIR/postinstall.js"         "$OUTPUT/cli/scripts/postinstall.js"
render "$TEMPLATE_DIR/postinstall.d.ts"       "$OUTPUT/cli/scripts/postinstall.d.ts"
render "$TEMPLATE_DIR/cli-index.ts"           "$OUTPUT/cli/src/index.ts"
render "$TEMPLATE_DIR/cli-types-index.ts"     "$OUTPUT/cli/src/types/index.ts"

# Select config and default rc templates based on backend presence
if $WITH_BACKEND; then
  render "$TEMPLATE_DIR/cli-config-registry.ts"  "$OUTPUT/cli/src/lib/config-file.ts"
  render "$TEMPLATE_DIR/rc-default-registry.json" "$OUTPUT/cli/${RC_NAME}rc.default.json"
else
  render "$TEMPLATE_DIR/cli-config-file.ts"      "$OUTPUT/cli/src/lib/config-file.ts"
  copy   "$TEMPLATE_DIR/rc-default.json"          "$OUTPUT/cli/${RC_NAME}rc.default.json"
fi

# ── Backend package (optional) ─────────────────────────────────────────────────

if $WITH_BACKEND; then
  mkdir -p "$OUTPUT/backend/src/routes" "$OUTPUT/backend/src/middleware" \
           "$OUTPUT/backend/src/services" "$OUTPUT/backend/src/types"

  render "$TEMPLATE_DIR/backend-package.json"  "$OUTPUT/backend/package.json"
  copy   "$TEMPLATE_DIR/tsconfig.sub.json"     "$OUTPUT/backend/tsconfig.json"
  render "$TEMPLATE_DIR/backend-index.ts"      "$OUTPUT/backend/src/index.ts"
  render "$TEMPLATE_DIR/backend-app.ts"        "$OUTPUT/backend/src/app.ts"
  render "$TEMPLATE_DIR/backend-config.ts"     "$OUTPUT/backend/src/config.ts"
  render "$TEMPLATE_DIR/Dockerfile"            "$OUTPUT/backend/Dockerfile"
fi

# ── Tests package (optional) ──────────────────────────────────────────────────

if $WITH_TESTS; then
  mkdir -p "$OUTPUT/tests/integration" "$OUTPUT/tests/helpers" "$OUTPUT/tests/fixtures"

  render "$TEMPLATE_DIR/tests-package.json"    "$OUTPUT/tests/package.json"
  copy   "$TEMPLATE_DIR/tsconfig.sub.json"     "$OUTPUT/tests/tsconfig.json"
  copy   "$TEMPLATE_DIR/vitest.config.ts"      "$OUTPUT/tests/vitest.config.ts"
  render "$TEMPLATE_DIR/test-helpers.ts"       "$OUTPUT/tests/helpers/index.ts"
fi

# ── Scripts ────────────────────────────────────────────────────────────────────

mkdir -p "$OUTPUT/scripts"
render "$TEMPLATE_DIR/version-bump.sh"     "$OUTPUT/scripts/version-bump.sh"
render "$TEMPLATE_DIR/version-sync.sh"     "$OUTPUT/scripts/version-sync.sh"
render "$TEMPLATE_DIR/check-versions.sh"   "$OUTPUT/scripts/check-versions.sh"
copy   "$TEMPLATE_DIR/pre-commit.sh"       "$OUTPUT/scripts/pre-commit.sh"
render "$TEMPLATE_DIR/setup-hooks.sh"      "$OUTPUT/scripts/setup-hooks.sh"

chmod +x "$OUTPUT/scripts/"*.sh

# ── Agent instruction file ──────────────────────────────────────────────────────────────

render "$TEMPLATE_DIR/agents-md.md" "$OUTPUT/$AGENT_FILE"

# Process the completion sync rule sentinel block:
#   --with-completion: keep content, remove only the sentinel comment lines
#   default:           remove the entire block (sentinels + content)
if $WITH_COMPLETION; then
  awk '/<!-- COMPLETION_SYNC_RULE_START -->/{next} /<!-- COMPLETION_SYNC_RULE_END -->/{next} 1' \
    "$OUTPUT/$AGENT_FILE" > "$OUTPUT/${AGENT_FILE}.tmp"
else
  awk '/<!-- COMPLETION_SYNC_RULE_START -->/,/<!-- COMPLETION_SYNC_RULE_END -->/{next} 1' \
    "$OUTPUT/$AGENT_FILE" > "$OUTPUT/${AGENT_FILE}.tmp"
fi
mv "$OUTPUT/${AGENT_FILE}.tmp" "$OUTPUT/$AGENT_FILE"

# Process the docs sync rule + tree sentinel blocks:
#   --no-docs:  remove the entire blocks (sentinels + content)
#   default:    keep content, remove only the sentinel comment lines
if $NO_DOCS; then
  awk '/<!-- DOCS_SYNC_RULE_START -->/,/<!-- DOCS_SYNC_RULE_END -->/{next} /<!-- DOCS_TREE_START -->/,/<!-- DOCS_TREE_END -->/{next} 1' \
    "$OUTPUT/$AGENT_FILE" > "$OUTPUT/${AGENT_FILE}.tmp"
else
  awk '/<!-- DOCS_SYNC_RULE_START -->/{next} /<!-- DOCS_SYNC_RULE_END -->/{next} /<!-- DOCS_TREE_START -->/{next} /<!-- DOCS_TREE_END -->/{next} 1' \
    "$OUTPUT/$AGENT_FILE" > "$OUTPUT/${AGENT_FILE}.tmp"
fi
mv "$OUTPUT/${AGENT_FILE}.tmp" "$OUTPUT/$AGENT_FILE"

# ── Docs (unless --no-docs) ──────────────────────────────────────────────────

if ! $NO_DOCS; then
  mkdir -p "$OUTPUT/docs"

  render "$TEMPLATE_DIR/docs-quickstart.md"      "$OUTPUT/docs/quickstart.md"
  render "$TEMPLATE_DIR/docs-configuration.md"    "$OUTPUT/docs/configuration.md"
  render "$TEMPLATE_DIR/docs-dev.md"              "$OUTPUT/docs/dev.md"

  if $WITH_BACKEND; then
    render "$TEMPLATE_DIR/docs-api-reference.md"  "$OUTPUT/docs/api-reference.md"
  fi
fi

# ── .env.example ──────────────────────────────────────────────────────────────

if $WITH_BACKEND; then
  cat > "$OUTPUT/.env.example" << EOF
# Backend
REGISTRY_TOKEN=changeme
REGISTRY_PUBLIC_READ=true
STORAGE_DIR=./storage
PORT=3000

# CLI (override ~/.${RC_NAME}rc.json)
${ENV_PREFIX}_TOKEN=
${ENV_PREFIX}_REGISTRY=
EOF
fi

# ── Summary ───────────────────────────────────────────────────────────────────

echo ""
echo "✅ Project scaffolded at $OUTPUT"
echo "   Agent instruction: $AGENT_FILE"
$WITH_COMPLETION && echo "   Shell completion sync rule: injected"
! $NO_DOCS && echo "   Documentation: docs/"
echo ""
echo "Next steps:"
echo "  cd $OUTPUT"
echo "  pnpm install"
echo "  pnpm build"
echo "  pnpm test"

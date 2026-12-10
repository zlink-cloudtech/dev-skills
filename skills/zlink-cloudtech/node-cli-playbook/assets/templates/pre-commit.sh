#!/usr/bin/env bash
# pre-commit.sh — Fast local lint checks.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo "▶ [1/2] Lint (tsc + eslint + prettier + markdownlint)..."
pnpm lint:all
echo ""

echo "▶ [2/2] Version consistency..."
bash scripts/check-versions.sh
echo ""

echo "✓ All pre-commit checks passed"

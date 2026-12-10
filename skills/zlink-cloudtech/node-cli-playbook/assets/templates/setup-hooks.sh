#!/usr/bin/env bash
# setup-hooks.sh — Install git hooks for local development.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOOKS_DIR="$REPO_ROOT/.git/hooks"

mkdir -p "$HOOKS_DIR"

cat > "$HOOKS_DIR/pre-commit" << 'EOF'
#!/usr/bin/env bash
exec bash scripts/pre-commit.sh
EOF
chmod +x "$HOOKS_DIR/pre-commit"

echo "✓ Git hooks installed"

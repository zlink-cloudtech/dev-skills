# Version Consistency Management

## Contents

- [Principle](#principle)
- [Three Scripts](#three-scripts)
- [version-bump.sh Core Logic](#version-bumpsh-core-logic)
- [version-sync.sh Core Logic](#version-syncsh-core-logic)
- [check-versions.sh](#check-versionssh)

## Principle

Single source of truth: `VERSION` file at repo root. All manifests cascade from it.

```
VERSION                          ← sole source (e.g. "1.0.16")
  ↓ (version-sync.sh)
├── backend/package.json         ← "version"
├── cli/package.json             ← "version"
├── cli/src/index.ts             ← .version("...")
└── charts/.../Chart.yaml        ← version + appVersion
```

## Three Scripts

| Script | Purpose |
|--------|---------|
| `version-bump.sh [patch\|minor\|major\|<ver>]` | Increment VERSION → sync → commit `[skip ci]` → tag → push |
| `version-sync.sh` | Read VERSION → write to all manifests (no commit) |
| `check-versions.sh` | Verify all manifests match VERSION; exit 1 on mismatch |

## version-bump.sh Core Logic

```bash
#!/usr/bin/env bash
set -euo pipefail

PUSH_REF=""
bump="${1:-patch}"
shift || true

while [[ $# -gt 0 ]]; do
  case "$1" in
    --push-ref) PUSH_REF="${2:?}"; shift 2 ;;
    *) echo "Unknown: $1" >&2; exit 1 ;;
  esac
done

CURRENT=$(cat VERSION)
IFS='.' read -r major minor patch_v <<< "$CURRENT"

case "$bump" in
  patch) new="$major.$minor.$((patch_v + 1))" ;;
  minor) new="$major.$((minor + 1)).0" ;;
  major) new="$((major + 1)).0.0" ;;
  *)     new="$bump" ;;  # exact version
esac

echo "$new" > VERSION
bash scripts/version-sync.sh

git add VERSION backend/package.json cli/package.json cli/src/index.ts
git commit -m "chore: release $new [skip ci]"
git tag -a "v$new" -m "v$new"

TARGET="${PUSH_REF:-main}"
git push origin "HEAD:${TARGET}" --follow-tags
```

## version-sync.sh Core Logic

```bash
#!/usr/bin/env bash
set -euo pipefail
VER=$(cat VERSION | tr -d '[:space:]')

# package.json files — use node for safe JSON manipulation
for pkg in backend/package.json cli/package.json; do
  [[ -f "$pkg" ]] || continue
  node -e "
    const p=require('./$pkg');
    p.version='$VER';
    require('fs').writeFileSync('./$pkg',JSON.stringify(p,null,2)+'\n');
  "
done

# cli/src/index.ts — replace .version("x.y.z")
if [[ -f cli/src/index.ts ]]; then
  sed -i "s/\.version(\"[^\"]*\"/.version(\"$VER\"/" cli/src/index.ts
fi

# Helm Chart.yaml (if exists)
if [[ -f charts/*/Chart.yaml ]]; then
  for chart in charts/*/Chart.yaml; do
    sed -i "s/^version:.*/version: $VER/" "$chart"
    sed -i "s/^appVersion:.*/appVersion: \"$VER\"/" "$chart"
  done
fi
```

## check-versions.sh

```bash
#!/usr/bin/env bash
set -euo pipefail
VER=$(cat VERSION | tr -d '[:space:]')
ERRORS=0

check() {
  local file="$1" actual="$2"
  if [[ "$actual" != "$VER" ]]; then
    echo "MISMATCH: $file has '$actual', expected '$VER'" >&2
    ERRORS=$((ERRORS + 1))
  fi
}

for pkg in backend/package.json cli/package.json; do
  [[ -f "$pkg" ]] && check "$pkg" "$(node -p "require('./$pkg').version")"
done

exit $ERRORS
```

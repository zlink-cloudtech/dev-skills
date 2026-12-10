# CI/CD Workflow Chain

## Contents

- [Three-Stage Chain](#three-stage-chain)
- [Reusable Composite Action](#reusable-composite-action)
- [CI (Validate)](#ci-validate)
- [Release (Version Bump)](#release-version-bump)
- [Publish (Three Parallel Jobs)](#publish-three-parallel-jobs)

## Three-Stage Chain

```
Code Push → CI (lint + test + build)
              ↓ (success, main branch)
              Release (version-bump → commit [skip ci] → tag v*.*.*)
              ↓ (tag push via GH_PAT)
              Publish (Docker ∥ NPM ∥ Helm) — three parallel jobs
```

> **Key decision**: Release uses `secrets.GH_PAT` (PAT with `repo` scope).
> Tags pushed by `GITHUB_TOKEN` do NOT trigger other workflows.

## Reusable Composite Action

```yaml
# .github/actions/setup-pnpm/action.yml
name: Setup pnpm
inputs:
  node-version: { default: "20" }
  pnpm-version: { default: "9" }
runs:
  using: composite
  steps:
    - uses: pnpm/action-setup@v2
      with: { version: "${{ inputs.pnpm-version }}" }
    - uses: actions/setup-node@v4
      with: { node-version: "${{ inputs.node-version }}", cache: pnpm }
    - run: pnpm install --frozen-lockfile
      shell: bash
```

## CI (Validate)

```yaml
# .github/workflows/ci.yml
name: CI
on:
  push:
    branches: [main]
    paths: [backend/**, cli/**, charts/**, tests/**]
  pull_request:
    branches: [main]

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-pnpm
      - run: pnpm --filter=<backend> build
      - run: pnpm --filter=<cli> build
      - run: pnpm lint
      - run: pnpm lint:eslint
      - run: pnpm lint:prettier
      - run: pnpm test
```

## Release (Version Bump)

```yaml
# .github/workflows/release.yml
name: Release
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]
  workflow_dispatch:
    inputs:
      bump_type: { default: patch, type: choice, options: [patch, minor, major] }

concurrency: { group: release, cancel-in-progress: false }

jobs:
  release:
    runs-on: ubuntu-latest
    if: >-
      github.event_name == 'workflow_dispatch' ||
      (github.event.workflow_run.conclusion == 'success' &&
       github.event.workflow_run.event == 'push')
    steps:
      - uses: actions/checkout@v4
        with:
          token: ${{ secrets.GH_PAT }}
          fetch-depth: 0
      - uses: ./.github/actions/setup-pnpm
      - run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
      - run: bash scripts/version-bump.sh ${{ inputs.bump_type || 'patch' }} --push-ref main
```

## Publish (Three Parallel Jobs)

```yaml
# .github/workflows/publish.yml
name: Publish
on:
  push:
    tags: ["v*.*.*"]

jobs:
  docker:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v5
        with:
          context: .
          file: backend/Dockerfile
          push: true
          platforms: linux/amd64,linux/arm64
          tags: ghcr.io/${{ github.repository }}/registry:${{ github.ref_name }}

  npm:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup-pnpm
      - run: pnpm --filter=<cli> build
      - run: pnpm --filter=<cli> publish --no-git-checks
        env:
          NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - uses: softprops/action-gh-release@v2
        with:
          generate_release_notes: true

  helm:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: azure/setup-helm@v4
      - run: |
          helm lint charts/*/
          helm package charts/*/
      - run: |
          echo ${{ secrets.GITHUB_TOKEN }} | helm registry login ghcr.io -u ${{ github.actor }} --password-stdin
          helm push *.tgz oci://ghcr.io/${{ github.repository_owner }}/charts
```

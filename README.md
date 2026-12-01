# action-publisher

Idempotent release CLI for GitHub Action repositories using [Changesets](https://github.com/changesets/changesets) (`changesets/action@v1`).

## Features

1. **Annotated SemVer tag (`vX.Y.Z`)**: Reads `package.json#version` and creates & pushes an annotated git tag.
2. **Safe floating major tag (`v0`, `v1`, ...)**: Inspects remote SemVer tags (`git ls-remote --tags --refs`) and force-updates the floating major tag **only when the version is the latest stable release (`^v\d+\.\d+\.\d+$`) in that major** — never overwriting it for prereleases or older backport releases.
3. **GitHub Release via REST API**: Extracts the matching version section from `CHANGELOG.md` (falling back to GitHub's `generate_release_notes: true`) and creates a GitHub Release with `prerelease: true` when applicable — zero `gh` CLI dependency.
4. **Idempotent partial-failure recovery**: Reconciles all 3 stages independently so re-running after a partial failure completes only missing stages, and regular pushes to `main` are safe no-ops.

## Installation

```bash
pnpm add -D action-publisher
```

## Usage with `changesets/action@v1`

Let `changesets/action` manage **Version Packages PRs** only, and run `action-publisher` as an independent step when no pending changesets remain (`hasChangesets == 'false'`):

```yaml
name: Release

on:
  push:
    branches: [main]
  workflow_dispatch:

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: false

permissions:
  contents: write
  pull-requests: write

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0

      - uses: voidzero-dev/setup-vp@v1
        with:
          cache: true

      - run: vp install --frozen-lockfile

      - uses: changesets/action@v1
        id: changesets
        with:
          version: vp run --no-cache version
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

      - if: steps.changesets.outputs.hasChangesets == 'false'
        run: vp exec action-publisher
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

> **Why `if: steps.changesets.outputs.hasChangesets == 'false'`?**
> When pending changesets exist, `changesets/action` switches the local working tree to the `changeset-release/main` branch to open or update the Version Packages PR. Guarding the second step ensures `action-publisher` only runs on `main` after the Version Packages PR is merged (and safely no-ops on regular pushes).

## CLI Options

```text
action-publisher [options]

  --cwd <dir>           Target package directory (default: ".")
  --remote <name>       Git remote name (default: "origin")
  --no-major-tag        Disable floating major tag (v0/v1/...) update
  --no-github-release   Skip GitHub Release creation
  --dry-run             Plan actions without pushing tags or creating releases
  --json                Output structured JSON
  --version             Show CLI version
  --help                Show help
```

## Programmatic API

```ts
import { publish } from 'action-publisher';

const result = await publish({
  cwd: '.',
  remote: 'origin',
  dryRun: false,
});
```

## License

[MIT](./LICENSE) © Wonhee Lee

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
        with:
          version: vp run --no-cache version
          publish: vp exec action-publisher
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

> **Note:** Because `action-publisher` manages GitHub Releases directly and does not emit `New tag:` markers to stdout, `changesets/action@v1` will not attempt a duplicate release (no `createGithubReleases: false` needed) and its `outputs.published` stays `false`. If a downstream step needs structured publish status, run `action-publisher --json` in a separate step guarded by `if: steps.changesets.outputs.hasChangesets == 'false'`.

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

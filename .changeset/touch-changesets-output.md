---
'action-publisher': patch
---

Fixed `publish` triggering a missing `CHANGESETS_OUTPUT` warning under `changesets/action@v2` by creating an empty file at `CHANGESETS_OUTPUT` when set (non-destructively, skipped on `--dry-run`).

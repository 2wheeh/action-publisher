---
'action-publisher': minor
---

Decouple `action-publisher` from `changesets/action`'s `publish:` hook for cleaner 2-step workflows:

- Remove raw `New tag:` stdout emission and `createCli`'s `onNewTag` option so `incur` structured output stays clean and avoids 422 duplicate-release conflicts with `changesets/action`.
- Document `--no-major-tag` and `--no-github-release` directly in CLI `--help` option descriptions and update README with the 2-step `changesets/action@v1` workflow.
- Always include the current stable tag in floating major tag candidates to guard against remote `ls-remote` consistency lag immediately after `git push`.
- Support `git+https://` and `git+ssh://` repository URLs in `GitHub.parseRepository`.

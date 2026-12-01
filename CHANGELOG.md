# action-publisher

## 0.2.0

### Minor Changes

- [#1](https://github.com/2wheeh/action-publisher/pull/1) [`834f87e`](https://github.com/2wheeh/action-publisher/commit/834f87e401232bfbe701dccdebbc2294d58cc235) Thanks [@2wheeh](https://github.com/2wheeh)! - **Breaking:** Removed `New tag:` stdout emission from the CLI and removed the `onNewTag` option from `createCli`. This prevents duplicate `422` GitHub Release conflicts when running under `changesets/action@v1` `publish:`, leaving `changesets/action`'s `outputs.published` as `false`. Remove `onNewTag` from `createCli` calls, and use `action-publisher --json` if downstream steps need structured publish status.
  
  ```diff
   const cli = createCli({
     fetch,
  -  onNewTag: (tag) => console.log(tag),
   });
  ```

### Patch Changes

- [#1](https://github.com/2wheeh/action-publisher/pull/1) [`834f87e`](https://github.com/2wheeh/action-publisher/commit/834f87e401232bfbe701dccdebbc2294d58cc235) Thanks [@2wheeh](https://github.com/2wheeh)! - Fixed `publish` omitting the newly pushed stable tag from floating major tag comparison when `git ls-remote` lags immediately after push.

- [#1](https://github.com/2wheeh/action-publisher/pull/1) [`834f87e`](https://github.com/2wheeh/action-publisher/commit/834f87e401232bfbe701dccdebbc2294d58cc235) Thanks [@2wheeh](https://github.com/2wheeh)! - Fixed `GitHub.parseRepository` failing to parse `git+https://` and `git+ssh://` repository URLs such as `package.json#repository.url`.

## 0.1.0

### Minor Changes

- [`120135f`](https://github.com/2wheeh/action-publisher/commit/120135f225d041a63c639f5206119eee4654c9d2) Thanks [@2wheeh](https://github.com/2wheeh)! - Initial release (beta): idempotent GitHub Action release CLI built with `incur` for annotated SemVer tags, floating major tags (`v0`, `v1`, ...), and GitHub Releases via REST API.

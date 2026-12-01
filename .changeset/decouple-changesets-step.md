---
'action-publisher': minor
---

**Breaking:** Removed `New tag:` stdout emission from the CLI and removed the `onNewTag` option from `createCli`. This prevents duplicate `422` GitHub Release conflicts when running under `changesets/action@v1` `publish:`, leaving `changesets/action`'s `outputs.published` as `false`. Remove `onNewTag` from `createCli` calls, and use `action-publisher --json` if downstream steps need structured publish status.

```diff
 const cli = createCli({
   fetch,
-  onNewTag: (tag) => console.log(tag),
 });
```

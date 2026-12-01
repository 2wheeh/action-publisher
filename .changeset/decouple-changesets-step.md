---
'action-publisher': minor
---

**Breaking:** Removed `New tag:` stdout emission from the CLI and removed the `onNewTag` option from `createCli`. Run `action-publisher` as a separate step after `changesets/action@v1` when `hasChangesets == 'false'` instead of passing it to `publish:`, and remove `onNewTag` from `createCli` calls.

```diff
 - uses: changesets/action@v1
+  id: changesets
   with:
     version: vp run --no-cache version
-    publish: vp exec action-publisher
   env:
     GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
+
+- if: steps.changesets.outputs.hasChangesets == 'false'
+  run: vp exec action-publisher
+  env:
+    GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

```diff
 const cli = createCli({
   fetch,
-  onNewTag: (tag) => console.log(tag),
 });
```

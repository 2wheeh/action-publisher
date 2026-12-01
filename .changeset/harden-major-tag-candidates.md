---
'action-publisher': patch
---

Fixed `publish` omitting the newly pushed stable tag from floating major tag comparison when `git ls-remote` lags immediately after push.

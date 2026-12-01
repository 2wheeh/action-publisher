---
'action-publisher': patch
---

Fixed `GitHub.parseRepository` failing to parse `git+https://` and `git+ssh://` repository URLs such as `package.json#repository.url`.

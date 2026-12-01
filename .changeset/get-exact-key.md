---
'@layerstack/utils': patch
---

fix(get): Read a key spelled exactly as the path (e.g. `{ "a.b": 1 }`) before following it as a nested path

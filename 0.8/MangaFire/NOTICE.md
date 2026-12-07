MangaFire request-signing attribution

The request-signing routine in source.js is adapted from VrfSigner.kt in keiyoushi/extensions-source:
https://github.com/keiyoushi/extensions-source/blob/eafc5c6733fc93b95786af74e572d67124111766/src/all/mangafire/src/eu/kanade/tachiyomi/extension/all/mangafire/VrfSigner.kt

Upstream license: Apache License 2.0, reproduced in Apache-2.0.txt.
Modifications: JavaScript port, portable Base64 decoding, and Paperback request integration.
The source does not load third-party extension code at runtime.

The public website may change its signing tables or access requirements. HTTP 403 errors should be investigated against the current website protocol before changing the signing implementation.

# File types and validation

**Status: Implemented.**

The allowlist is categorized and configurable in `server/config/file-types.js`. By default 85 extensions across six categories are enabled:

- **documents**: pdf, doc/docx, xls/xlsx, ppt/pptx, odt/ods/odp, rtf, txt, md, csv, json, xml, yaml/yml
- **images**: jpg/jpeg, png, gif, webp, bmp, tiff/tif, ico, avif, heic/heif, svg (download-only)
- **audio**: mp3, wav, ogg/oga, flac, aac, m4a, wma, opus
- **video**: mp4/m4v, mkv, avi, mov, webm, mpeg/mpg, 3gp
- **archives**: zip, 7z, tar, gz, tgz, bz2, xz
- **code**: py, js/jsx, ts/tsx, html, css/scss, java, c/cpp/h/hpp, go, rs, php, rb, sh/bash, ps1, sql, ipynb, toml, ini, conf, log, `.env.example`
- **high-risk (off by default)**: iso, dmg, apk, deb, rpm, bin, exe, dll, so, jar, class

## Checks applied to every upload

1. Filename normalized; path components, control chars and unsafe symbols stripped; `.env.example` preserved.
2. Extension checked against enabled categories, `DENIED_FILE_EXTENSIONS`, and high-risk policy.
3. Browser `Content-Type` is **not trusted**; a mismatched specific type is rejected.
4. Magic bytes are detected with `file-type` (plus custom ASF/AVI/AR checks). Extension, declared MIME and magic must agree; text formats must be valid UTF-8.
5. ZIP/OOXML/ODF containers have their central directory inspected: entry count, expanded size, compression ratio, path traversal, symlinks, encryption and nested archives. Other archives are inspected with `7z`.
6. Password-protected archives are rejected because their contents cannot be inspected.
7. Category risk policy applied: SVG/HTML/code/scripts/executables are download-only and never rendered or executed.
8. Malware scan must return `CLEAN` before the file is released.

## Configuration

`FILE_TYPE_CATEGORIES`, `ALLOWED_FILE_EXTENSIONS` (explicit override), `HIGH_RISK_FILES_ENABLED`, `ARCHIVE_MAX_ENTRIES`, `ARCHIVE_MAX_EXPANDED_MB`, `ARCHIVE_MAX_RATIO`, `ARCHIVE_MAX_DEPTH`, `ARCHIVE_REQUIRE_INSPECTION`.

`MAX_FILE_SIZE_MB=100` and `MAX_FILES_PER_UPLOAD=10`. No 10 MB restriction remains anywhere in the current code.

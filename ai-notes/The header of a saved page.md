# The header of a saved page

Since 2026-12-06 a saved page starts its root start tag with `data-sf-*` attributes. The format is in `doc/saved-page-header.md`; read that first.

## What the user decided (2026-12-06)

- One attribute per fact on `<html>`, including copies of the comment's URL, date and infobar text. The comment itself stays as upstream writes it: " (fork)" after its marker was dropped because PyWebScrapBook (`webscrapbook/scrapbook/indexer.py`) matches `Page saved with SingleFile\s+url:`, and a new line in the comment makes upstream's `extractInfobarData` throw.
- Always written: header version, scope, operation, UTC date, resource counts, browser and viewport, extension version, both commits.
- The checksum is the self-checking CRC-32 with a filler (`crc32 file` gives the value shown), chosen over a masked CRC-64/XZ and a masked CRC-32. It must not look like a security feature.
- The advisers' full answers (Astra 6.2, GPT 6 Pro, Fable) are in `../SingleFile/ai-code-reviews/2026-12-06-header-metadata/`, untracked.

## Where it is

- `modules/checksum.ts`: the solver, `setChecksum` (string), `setBytesChecksum`, `getChecksumStatus`. The filler only has to restore the CRC state after its last digit, so the equations are the same for every file and the file is read once.
- `core/header.ts`: `getHeader`, `setHeader`, `removeHeader`. `getPageData` in `core/index.ts` writes the header with the comment, under `insertSingleFileComment` (no checkbox in the extension, on by default), for the root document only.
- `modules/html-serializer.ts` keeps the quotes of the root's `data-sf-*` attributes under `compressHTML` and escapes `<` and `>` in them.
- `single-file-editor-helper.ts`: `updateHeader` and `setChecksum`, for the editor, which serializes its own document.
- `processors/compression/compression.ts`: the wrapper of a self-extracting archive reserves the slot (`EMPTY_SLOT`) and `buildArchive` fills it.
- Tests: `test/capture/checksum.ts`, `test/capture/header.ts`, `test/sfz-harness/byte-map.ts`.

## Things that cost time

- `run()` sets `options.win = null` before `getPageData`, so the browser and the viewport are read in the Runner's constructor.
- The infobar text of a capture comes from `infobarTemplate`; `infobarContent` is overwritten.
- `resourceCounts` is one object which the frames' options share by copy; the Runner makes it for the root only.
- A chunk of the string encoder must not end inside a surrogate pair, nor move its end for a lone high surrogate (3e1c92e757d6).
- The checksum has to be filled again by whoever changes bytes after core: the extensions do it after adding a byte order mark.

## Open

- Nothing verifies a file yet. Both advisers wanted the editor to check the raw bytes when it opens a file, warn on a mismatch, and write a fresh value only on a save the user asked for.
- No whole-file value for an archive which starts as a PNG image, nor for a plain ZIP. The wrapper of a self-extracting archive has the checksum and none of the other facts.
- With a URL over about 140 characters `<meta charset>` lies past the first 1024 bytes, since the URL is written twice in front of it. Chromium 158 and Firefox 161 read such a local file as UTF-8 all the same (measured 2026-12-06, also with non-ASCII text only after 100 KB).
- The two commits put a lower bound on the date of a page saved with `removeSavedDate`.
- The proof hash of `addProof` and `{digest-sha-256}` are taken before an application adds a byte order mark and fills the checksum again, so with `includeBOM` they are not those of the file (the mark alone already made them differ).
- The counts are of fetches (see the document): a stylesheet fetched again in another charset counts twice, and a frame dropped before the output still counts.
- The reviews of f7ecc3bcb22e..c986bb353951 are in ~/.ai-code-reviews; what they found and was taken is in 5579cd12856b, 70f97cb4f71c and 597110191cb2.

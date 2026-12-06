# The header of a saved page

A page saved by this fork says what it is in `data-sf-*` attributes at the start of its root start tag, one fact per attribute. A reader gets them from the first bytes of the file with a regular expression, without parsing HTML.

```html
<!DOCTYPE html> <html data-sf-crc32="e5cc6a43" data-sf-crc32-filler="114724577320" data-sf-header="1" data-sf-url="https://example.com/article?id=1" data-sf-saved="2026-12-06T14:03:11Z" data-sf-scope="page" data-sf-operation="capture" data-sf-extension="1.29.0" data-sf-extension-commit="2926c5229954256cf7073a11dbf45d5bb67f3daf" data-sf-core-commit="2875307b3269638c11b3f42972c98c4b2b5eac4d" data-sf-resources-embedded="212" data-sf-resources-failed="3" data-sf-resources-blocked="1" data-sf-resources-rejected="0" data-sf-resources-oversized="0" data-sf-browser="Firefox 146" data-sf-viewport="1280x720@2" lang="en"><!--
 Page saved with SingleFile 
 url: https://example.com/article?id=1 
 saved date: Sun Dec 06 2026 14:03:11 GMT+0000 (Coordinated Universal Time)
--><head>…
```

The comment after the root start tag is the one upstream SingleFile writes, unchanged: other programs find the URL and the date by their place in it, and PyWebScrapBook matches `Page saved with SingleFile` followed by white space and `url:`. Nothing is added to it. The header repeats its URL, date and infobar text.

## The attributes

They are written in this order, in front of the attributes the root element of the page had. Each value is double-quoted, with `&`, `"`, `<`, `>` and U+00A0 written as character references. The other attributes of the root have their `<` and `>` written the same way, so the root start tag ends at its first `>`. An attribute is absent when its fact is unknown or does not apply; a reader must not take an absent count for zero.

| Attribute | Example | Meaning |
|---|---|---|
| `data-sf-crc32` | `e5cc6a43` | The CRC-32 of the whole file; see below. |
| `data-sf-crc32-filler` | `114724577320` | Twelve digits which make that true; see below. |
| `data-sf-header` | `1` | The version of this header. It changes when a reader of version 1 would misread the file; new attributes do not change it. A reader takes no fact from a header of a version it does not know, and a writer replaces such a header whole. |
| `data-sf-url` | | The URL of the page captured, as in the comment. For a frame, the URL of the frame. |
| `data-sf-saved` | `2026-12-06T14:03:11Z` | When the page was captured, in UTC to the second: the instant of the comment's `saved date`. Absent with the option that removes the saved date. |
| `data-sf-info` | | The infobar text. The comment has it after `info:`, with `-->` broken by a space. Absent when there is none. |
| `data-sf-scope` | `page` | What was captured: `page`, `selection` (the elements selected by the user or by a selector of the options) or `frame` (one frame of the page the user was on). `page` does not promise that every resource was fetched. |
| `data-sf-operation` | `capture` | What wrote this file: `capture`, `resave` (a saved page was opened and saved again) or `editor` (the annotation editor saved it). |
| `data-sf-extension` | `1.29.0` | The version of the application which wrote the file. |
| `data-sf-extension-commit` | 40 hexadecimal digits | The git commit of that application, followed by `-dirty` when it was built from changed files. |
| `data-sf-core-commit` | 40 hexadecimal digits | The same for single-file-core. |
| `data-sf-resources-embedded` | `212` | How many of the fetches the capture made for the resources of the page and of its frames gave content it accepted. The five counts are of fetches, not of references: a resource referenced several times in a document is fetched once, one given as a `data:` URI is not fetched, the document itself is not counted, and a stylesheet fetched again in another charset counts twice. |
| `data-sf-resources-failed` | `3` | The fetches which failed: a network error, a timeout, a body which could not be read. |
| `data-sf-resources-blocked` | `1` | The fetches the capture did not make because the resource was mixed content. What the page or the browser blocked is not counted. |
| `data-sf-resources-rejected` | `0` | The fetches whose response the capture did not use: an empty body, an error status (an image is embedded whatever its status), HTML where an image, a font or a media file was expected. |
| `data-sf-resources-oversized` | `0` | The fetches whose response was over the maximum size the options set. |
| `data-sf-browser` | `Firefox 146` | The browser which captured the page and its major version, as its user agent names it. |
| `data-sf-viewport` | `1280x720@2` | The viewport in CSS pixels and the device pixel ratio, rounded to two decimals, when the capture started. They are among what decides which of the alternative images of the page (`srcset`, `<picture>`) the browser had loaded, and so which were saved. |

The version and the two commits are those of the build which wrote the file, as the application gives them, and the infobar text is the one of this save. The other facts are those of the capture: a page which is saved again or edited keeps its URL, date, scope, counts, browser and viewport, taken from its header and written again in its comment. A page saved again as a selection or as a frame gets that scope. A page from upstream SingleFile which is saved again or edited gets a header from its comment, without the facts the comment does not hold.

The header is written when the `insertSingleFileComment` option is on, which is its default in the extension, where no setting shows it. A page saved again without the option loses its header.

## The checksum

The checksum catches accidents: an edit made by hand, a truncated copy, a tool which rewrote or re-encoded the file. It is no protection against anyone, since whoever changes the file can compute the two attributes again.

1. The algorithm is CRC-32/ISO-HDLC, the CRC-32 of zlib, gzip, ZIP and PNG: width 32, polynomial 0x04C11DB7, initial value 0xFFFFFFFF, input and output reflected, final XOR 0xFFFFFFFF. The CRC-32 of the ASCII bytes `123456789` is `cbf43926`.
2. Its input is every byte of the stored file, from the first (a UTF-8 byte order mark included) to the last (the ZIP data of a self-extracting archive included). Nothing is masked, left out or normalized.
3. The CRC-32 of the file is the value of `data-sf-crc32`, written as 8 lowercase hexadecimal digits.
4. `data-sf-crc32-filler` is 12 digits from `0` to `7`. They carry no information: a writer chooses them so that rule 3 holds.
5. The two attributes are the first of the root start tag, spelled `<html data-sf-crc32="…" data-sf-crc32-filler="…"` with one space between them, and followed by white space, `/` or `>`. In front of the root start tag the file has nothing but an optional byte order mark, an optional doctype holding no `>`, and optional white space. All of this is in the first 1024 bytes of the file. The same text anywhere else is content.
6. A writer fills the two attributes last. The value is the CRC-32 the file has with all 20 digits written as `0`, and the filler is the smallest which makes it the CRC-32 of the file as stored, so two writers agree on both.

To check a file, compute its CRC-32 with anything and compare it with the attribute:

```
$ crc32 page.html
e5cc6a43
$ gzip -c page.html | tail -c 8 | od -An -tx4 | cut -d' ' -f2     # on a little-endian machine
e5cc6a43
$ python3 -c 'import sys, zlib; print("%08x" % zlib.crc32(open(sys.argv[1], "rb").read()))' page.html
e5cc6a43
```

`7z h`, `cksum -a crc32b` (GNU coreutils 9.6 and later, in decimal) and Node's `zlib.crc32` give the same number.

A reader reports one of three results. **ok**: the file has the slot of rule 5 and its CRC-32 is the value. **mismatch**: it has the slot and another CRC-32, or its root start tag names `data-sf-crc32` without holding the slot as written, which is what a tool that drops the quotes, moves the attributes or changes their case leaves. **none**: its root start tag does not name the checksum, as in a page saved without one; a file whose first bytes were destroyed is not told apart from that. A change of line endings, or a byte order mark added or removed, is a mismatch like any other change of bytes.

`getChecksumStatus`, `setChecksum` (for a string, which must start with U+FEFF when the file will start with a byte order mark) and `setBytesChecksum` in `modules/checksum.ts` are the reference reader and writers.

### How a writer finds the filler

The state of a CRC after some bytes depends on the bytes before them only through the state it had there. So the filler has one thing to do: bring the state after its last digit back to what it is when all 20 digits are `0`. What follows then gives the same CRC, which is the value.

Each digit is the byte 0x30 with three free bits, 36 in all. Changing one of them changes the 32-bit state after the filler by a value which depends only on which bit it is, and the changes of several bits add up with XOR. Finding the filler is therefore solving 32 linear equations with 36 unknowns over GF(2), and the equations are the same for every file. For this polynomial the 36 bits reach every state, so every file has a filler, while the 33 bits of 11 digits would reach half of the states. Of the 16 fillers which give the same state, the writer takes the smallest.

A writer which puts `crc32(file)` in the attribute without solving for the filler writes a file which does not check, but for one chance in four billion.

### Where there is none

- A ZIP file which is not self-extracting has no root start tag, and no checksum of the whole file. A page inside which was saved with a header has its own, and since the CRC-32 of a page is its value, the CRC-32 its ZIP entry records is the value of its `data-sf-crc32`. An entry encrypted with a password records no CRC-32.
- A self-extracting archive which starts as a PNG image has none: its root start tag is inside a PNG chunk, 45 bytes into the file, where rule 5 does not find it, and the CRC of that chunk depends on the 20 digits.
- The wrapper page of a self-extracting archive has the checksum of the file and no other fact of the header: those are on the root of the page inside the archive.
- A page whose root start tag is pushed past the first 1024 bytes by a doctype of about 900 bytes, or is behind a doctype holding `>`, gets the header without the two attributes of the checksum.
- The checksum is the one of the page encoded as UTF-8. An application which adds a byte order mark in front of the page, or takes it away, has to fill the checksum again.

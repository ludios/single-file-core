# Rebuilding `vendor/css-tree.js`

[`../vendor/css-tree.js`](../vendor/css-tree.js) is a custom build of
[@eslint/css-tree](https://www.npmjs.com/package/@eslint/css-tree), the ESLint
fork of [css-tree](https://www.npmjs.com/package/css-tree), with two patches
applied to the npm sources. The fork is installed under the `css-tree` alias in
`package.json`. It is maintained where upstream is not, and it parses nested
rules that upstream 3.2.1 kept as raw text, but it still carries the two
defects below.

`lib/utils/url.js`: `decode()` trims the whitespace at the end of an unquoted
`url()` before decoding the escapes, so a value ending in an escaped space,
`url(data:x\ )`, is trimmed onto its backslash and a special case for a
backslash in last position then replaced everything decoded so far with what
follows the backslash: the value came out as `" )"`. GitHub's Primer ships
such a value (`--brand-Prose-unorderedList-imageUrl`, an SVG bullet), which
SingleFile then fetched as a relative URL and replaced with an empty
resource. The patch stops the trim at an escaped whitespace, an odd number
of backslashes before it, and appends in the special case instead of
replacing. Reported upstream as https://github.com/csstree/csstree/issues/380.

`lib/syntax/atrule/supports.js`, `container.js`, `scope.js` and
`starting-style.js`: the `block()` hooks of these at-rules call
`this.Block(nested)` without the `allowNestedRules` option that `media.js` and
`layer.js` pass on, so inside a style rule, `.c { @supports (display: grid) {
em :not(.a) { … } .a { … } } }`, every item of their block was read as a
declaration, or kept as raw text where that failed, although a nested
conditional rule holds rules as well as declarations. The patch passes the
option on as `media.js` does. Not reported upstream yet.

Four earlier patches are gone since 4.1.4, which has the first three and a fix
of its own for the fourth: the token offset field widened from 24 to 27 bits
(a stylesheet larger than 16MB never finished parsing, see
https://github.com/gildas-lormeau/SingleFile/issues/1962), the `balance`
buffer cleared only over the part in use (every parse paid for the largest
source ever parsed), both fixed by https://github.com/eslint/csstree/pull/179,
`url()` encoding and decoding that append whole runs instead of one character
at a time, and a nested rule whose selector starts like a declaration, `em
:not(#i3), a:is(.b) { … }` or `em::before { … }`, read as a rule: 4.1.4 scans
the tokens after the colon at the nesting level of the ident, and unlike the
patch reads `prop: { … }` as a rule rather than a declaration. Since that
version, a source longer than 134,217,727 UTF-16 code units throws a
`RangeError` instead of corrupting the token stream. Since 4.1.5, the token
buffers grow with the number of tokens instead of the length of the source
(https://github.com/eslint/csstree/pull/185).

This directory rebuilds the file deterministically. All dependencies are
pinned to exact versions by `package.json` and `package-lock.json`:

```sh
cd css-tree-build
npm ci
npm run build
git diff --exit-code ../vendor/css-tree.js ../vendor/css-tree.d.ts
```

An empty diff means the checked-in files match what the sources produce. The
GitHub Actions workflow `.github/workflows/vendor.yml` runs the same steps on
every push. Without npm, `pnpm import` writes a `pnpm-lock.yaml` from the
`package-lock.json` for `pnpm install`, which exits with ERR_PNPM_IGNORED_BUILDS
on the build script of esbuild once the packages are installed (`node build.js`
works all the same); `pnpm import` once resolved `source-map-js` to a
newer version than the lock had, which renames the minified identifiers, so
check the versions it chose (an `overrides` entry in `pnpm-workspace.yaml` pins
one), and commit neither file.

The patches are applied to the readable npm sources by an esbuild plugin in
`build.js`, each guarded by exact occurrence counts: if a css-tree update
changes a patched file, the build fails loudly instead of silently dropping
the patch. The plugin registers one `onLoad` per patched FILE and applies
every patch for that file in it, because esbuild stops at the first `onLoad`
whose filter matches: two handlers on one file would silently drop the second
patch. The same guard catches that too, and did when the second
`TokenStream.js` patch was added. A patch for several files says how many it
expects (`files`), so that a file renamed by an update fails the build too.

## Updating css-tree

1. Bump the version in the `css-tree` alias in `package.json`
   (`npm:@eslint/css-tree@<version>`) and run `npm install`.
2. Run `npm run build`. If the build fails because a patched file changed,
   review that patch in `build.js` against the new sources (or drop it once
   upstream has the fix: the `url()` decoding, or the at-rule hooks dropping
   the nested-rules option).
3. Commit the regenerated `../vendor/css-tree.js` and `../vendor/css-tree.d.ts`
   together with the changes in this directory.

## The declaration file

`build.js` copies the package's `lib/index.d.ts` to
[`../vendor/css-tree.d.ts`](../vendor/css-tree.d.ts) so TypeScript can type
imports of `../vendor/css-tree.js`. The patch adds the missing `Scope` node
used by `modules/css-scope-prelude-parser.ts` for `@scope (root) to (limit)`.
Occurrence checks reject updates that no longer match the patch.

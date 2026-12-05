# Removing the remaining `any` types: research notes and handoff

Started 2026-10-12 by Claude Fable 5.1, working with Codex (gpt-5.6-sol, gpt-6.1-sol) on the type
design and gpt-6-astra on the wording of comments. Everything below names functions rather than
lines. Consultation transcripts live in ai-code-reviews/any-types/.

## Inventory

Counted with `rg '(:\s*any\b|\bas any\b|<any\b|\bany\[\]|,\s*any\b|\bany\s*[>|,)])'` over core/,
modules/, processors/ and the entry points (tests separately). Baseline before this work:

| where | before | after b285a82 | after 1a7ee80 | after 3908c9d | after 615a7a2 | after f2527eb | after 580c9d5 |
|---|---|---|---|---|---|---|---|
| sources | 435 | 311 | 257 | 227, of which 132 are `options: any` | 88, of which 1 is `options: any`, the generated template parser | 39, all of them decided to stay (below) but the two of template-formatter | unchanged: this work added type exports and one annotation to the sources |
| tests (test/capture, test/sfz-harness, and now test/cascade) | 432 | 471, the other sessions added suites | 475 | 480 | 482 | 483 | 29: frame-tree-nested 11, test/cascade 11, strip-types' two test strings |

Remaining per file after f2527eb, 39 in all: content-hooks-frames-web 17 (the native replacements:
stay); compression-router 6, compression-extract 5, compression 4, compression-display 1 (inside
functions pasted into archives, where every one needs a cast: stay; the `zip` global's annotation
could become `typeof import(...)`, left with them); template-parser 4 (generated: stays);
template-formatter 2 (the functions table and getValue's getter: the functions take the template's
strings and return strings or numbers, which getValue then treats as strings, so an honest type
would be `unknown` and fail every use; G, left alone). Stage 6, the tests, is what remains.

Remaining in the tests after 580c9d5, 29 in all: test/capture/frame-tree-nested.ts 11 (the simulated
windows: `view`, `received`, the message events, `evaluateFrameTree`'s `top` and module, `settle`,
`summarize`, the two `as any` on setTimeout and addEventListener); test/cascade 11 (chrome.ts's CDP
`send`/`nextEvent`/`evaluate` results and params, `Message.result`, `Pending.resolve`, page-entry.ts's
`chrome` and `singlefile` globals, probe.ts's `__cascade` global, generator.ts one); strip-types.ts 2
(inside test strings: stay). Everything else in test/ is typed.

Remaining per file after 615a7a2, 88 in all, by kind: content-hooks-frames-web 17 (the native
replacements, `screen`, `scrollingElement`, `NativeImage`, `paintWorklet`, `__defineGetter__`:
decided to stay); core/index 14 (getClass's rest args, executeTask's return, the BatchRequest
callbacks and addURL's options object, maffMetaDataPromise, the childNodes walk with
removeNode/hideNode/canHideNode, processStyleAttributes's return, removeDarkReaderStylesheets, a
sibling walk, log/warn); html-minifier 7 (its modules each take `node: any`, and the
createTreeWalker cast); compression-router 6, compression-extract 5, compression-display 1 and
compression 4 (archive-inlined functions, where no cast is possible, plus the `zip` global);
core/helper 6 (fixInvalidNesting's elements, two `index as any` setAttribute casts,
getResourcesInfo's element, a TextEncoder cast, flatten); processor-helper-common 5
(parseStylesheet's and parseValue's returns, removeIgnoredPreludeRules, hasNamespaceName,
isAcceptedRule); template-parser 4 (generated: stays); template-formatter 3 (the functions table,
getValue's getter and lengthData); html-serializer 3 (serialize's node, a parentNode, getTagName);
core/util 3 (FetchResponse.data, getFetchResponse's data, log); content-lazy-loader 2; and one each
in core/infobar, single-file-infobar and single-file-editor-helper (the infoData of
extractInfobarData), content-frame-tree (`(top as any).singlefile`), css-fonts-minifier
(testUnicodeRange's range), css-medias-alt-minifier (`Map<any, any>` stylesheets),
css-rules-minifier (the matchingSelectors expando); css-specificity's match is a comment.

Remaining per file after 3908c9d: core/index 27, processor-helper-common 23 (eight more than
before: the abstract declarations of the base carry `options: any` each), compression 19,
content-hooks-frames-web 17, core/util 17, processor-helper 13, processor-helper-inline 13,
core/helper 13, css-fonts-minifier 10, content-lazy-loader 8, content-frame-tree 8 (all
`options`), template-formatter 8, html-minifier 8, compression-packager 7.

Remaining per file after 1a7ee80: core/index 43, core/helper 25, core/util 23, compression 19,
content-hooks-frames-web 17, content-frame-tree 16, processor-helper 13, processor-helper-inline 13,
processor-helper-common 12 (all three now mostly `options`, `pageData`, `frameData`),
css-fonts-minifier 10 (all `options`), html-minifier 9, content-lazy-loader 8, template-formatter 8,
compression-packager 7.

Top files: css-rules-minifier 83, core/index 47, processor-helper-common 31, core/helper 30,
css-fonts-minifier 27, core/util 24, processor-helper 24, processor-helper-inline 24, compression 19,
content-hooks-frames-web 17, content-frame-tree 16.

## Root causes (the stages)

Most `any`s share a cause. Fixing the cause removes dozens at once, so the work is staged by cause,
roughly in order of leverage and independence.

### A. Untyped vendor modules (~150)

`import * as cssTree from "../vendor/css-tree.js"` resolves to a module with no declaration file.
Under `strict: false` TypeScript makes it `any` silently, so every css-tree node the code touches is
`any`: `ruleData`, `cssRules`, `declarations`, `declaration`, `selector`, `prelude`, `urlNode`,
`importNode`, `node`, `stylesheet` (the StyleSheet node), `cssRule.data`. Same for zip.js
(`zipWriter`, `zip`, zip writer options) and vendor/css-media-query-parser.js (`node`, `parentNode`
in css-media-query-utils).

Facts:
- vendor/css-tree.js is built by css-tree-build/build.js from `@eslint/css-tree@4.1.1` (aliased as
  `css-tree`), which ships `lib/index.d.ts` (3364 lines): `List<T>`, `ListItem<T>`, `CssNode` union,
  interfaces `Rule`, `Atrule`, `Block`, `Declaration`, `Selector`, `SelectorList`, `Url`, `Value`,
  `Raw`, `StyleSheet`, `MediaQueryList`..., plus `parse`, `generate`, `walk`, `find`, `findAll`,
  `clone`, `lexer`. The nodes are interfaces, so they can be augmented.
- vendor/zip/zip.js is built by zip-build/rollup.config.js from `@zip.js/zip.js@2.23.0`, which ships
  `index.d.ts` (5860 lines). The sources import `configure, deflateRaw, BlobReader, TextReader,
  TextWriter, ZipWriter, ZipReader, Uint8ArrayReader, Uint8ArrayWriter`.
- The css-tree API the code uses: generate(34), parse(23), find(17), walk(9), lexer(3), findAll(3),
  clone(3). List API: head(48), filter(6), remove(5), size(3), appendData(2), toArray, replace,
  forEach, clear. Node fields: block, type, name, prelude, children, value, data, next, property,
  head, prev.
- SingleFile writes its own expandos onto css-tree nodes: on rules/at-rules `layerSegments`,
  `order`, `hasUnqueryableSelector`, `hasNestedUnqueryablePseudoClass`; on `@import` url nodes
  `importedChildren`, `importedLayerName`, `importedMediaText`, `importedSupportsCondition`,
  `anonymousLayerSegments`. These need declaring somewhere (module augmentation or wrapper types).
- A TypeScript sibling `vendor/css-tree.d.ts` is picked up automatically for the `.js` import. The
  strip-types suite skips `.d.ts` files, ../SingleFile's rollup ignores them, and tsconfig's
  `include` already covers the directories.

### B. The options bag (~95)

`options: any` everywhere. One object carries three kinds of thing:
1. User configuration: the fields of `DEFAULT_CONFIG` in ../SingleFile/src/core/bg/config.js (and
   whatever single-file-cli adds). 163 distinct `options.X` are read in the core.
2. Per-capture context that the extension (../SingleFile/src/core/content/content.js,
   bg/autosave.js) and the core itself (single-file.ts `init`/`getPageData`, Runner constructor in
   core/index.ts) write onto the same object: `doc`, `win`, `frames`, `url`, `baseURI`,
   `rootDocument`, `updatedResources`, `fontTests`, `stylesheetReferrers`, `generatedDataURIs`, and
   the output of `preProcessDoc` (`canvases`, `fonts`, `worklets`, `stylesheets`, `linkStylesheets`,
   `images`, `posters`, `videos`, `usedFonts`, `usedFontsCharacters`, `shadowRoots`, `referrer`,
   `scrollPosition`, `adoptedStyleSheets`, `manifestData`), plus `visitDate`, `saveDate`, `saveUrl`,
   `title`, `info`, `content`, `embeddedImage`, `embeddedPdf`, `tabId`, `tabIndex`, `taskId`,
   `windowId`, `frameId`, `scrolling`, `manifestEntries`, `inlineStylesheetsRefs`, `zipScript`,
   `resourceReferrer`, `customProperties`, `extraDataSize`...
   `getFilteredOptions` in modules/template-formatter.ts and `onInitUserScript` in core/helper.ts
   each hold a hand-maintained list of these to strip before exposing options to templates or user
   scripts: a split type would make those lists checkable.
3. Unrelated objects also called `options`: the fetch options of `util.getContent` (`asBinary`,
   `expectedType`, `maxResourceSize`, `inline`, `charset`, `frameId`, `resourceReferrer`,
   `acceptHeaders`, `networkTimeout`, `referrerPolicy`...), the zip writer options in
   processors/compression (`level`, `password`, `bufferedWrite`, `comment`...), `utilOptions` of
   `util.getInstance` (`fetch`, `frameFetch`), `initOptions` of single-file.ts.
   `normalizeOptions` in core/helper.ts also maps `DEPRECATED_OPTION_NAMES` to current names.

### C. Capture-state maps (~55)

- `stylesheets: Map<any, any>`: key is `{ element }` (processor-helper.ts), the `element` itself
  (processor-helper-inline.ts) or `{ urlNode, importNode, importParent, importDeclaresLayer }` for
  `@import`s; value is `{ stylesheet: StyleSheet node, mediaText?, scope?, scoped?, url? }`.
  core/helper.ts `StylesheetEntry` already has `stylesheetInfo: any; key: any`.
- `styles: Map<Element, any>`: element to its parsed inline `style` declaration list.
- `resources: Record<string, Map<any, any>>` in the Processor: `cssVariables`, `fonts`, `worklets`,
  `stylesheets`, `scripts`, `images`, `frames`, each a Map from index (or url node) to a record like
  `{ name, content, extension, contentType, url }`. `getAdditionalPageData` flattens it.
- `fonts`, `fontResources`, `fontDeclarations: Map<any, any>`, `fontTests: Map<string, boolean>`,
  `FontsDetails.fonts: Map<any, any[]>`, `repeatedFonts: Set<any>`.

### D. Plumbing never named (~30)

- `batchRequest: any` (~12): the `BatchRequest` class in core/index.ts. Typing it in core/lib/
  needs an `import type` from core/index.ts (type-only, erased; check oxlint `import/no-cycle`).
- `utilInstance: any` (4): `ReturnType<typeof getInstance>` from core/util.ts.
- `processorHelper: any` (3) and `getProcessorHelperClass(): any` in core/processor-helper.ts:
  return the union of the two builders' classes (already on global-todo.md).
- `cssTreeInstance: any`: `typeof cssTree`.
- `win: any` (3): `Window & typeof globalThis`.

### E. Records the core builds itself (~90)

- `pageData` (~15): `title, filename, content, url, doctype, viewport, resources, stats, mimeType,
  comment, hash, links, manifest, archiveTime, tocContent`.
- `frameData` (~5) and frame-tree `message` (~6) in processors/frame-tree and processor-helper:
  `windowId, url, baseURI, title, content, processed, requestedFrame, runner, frameElement` plus
  the preProcessDoc fields; messages carry `method, sessionId, windowId, frames, options,
  requestedFrameId, scrolling, waitForFrames, type`.
- Manifest records (~10): `manifestData` (`url, timeOrigin, lastModified, navigation, environment,
  timings`), `manifestEntry` in core/util.ts, `getManifest`/`getManifestOptions` in core/index.ts,
  `timingData`.
- `docContext` and `processingContext` in modules/css-rules-minifier.ts (~45): the per-document and
  per-rule state of the rules minifier. Field lists are in the transcripts.
- `elementsInfo`/`data` of `getElementsInfo` (~6), `infoData` of `extractInfobarData` (3),
  `pages` of compression-packager (4), fonts-minifier records `fontsInfo`, `fontInfo`,
  `declaredFonts`, `selectedFonts` (~15).

### F. DOM looseness (~35)

- `node: any` for childNodes walks in html-minifier, html-serializer, core/index.ts `removeNode`,
  `hideNode`, `canHideNode`, compression `getContent`: `Node`/`ChildNode` with narrowing.
- Casts around number-to-string conversions: `setAttribute(..., index as any)` in core/helper.ts,
  z-index in core/index.ts (global-todo.md "Casts that hide number-to-string conversions").
- Nonstandard or legacy DOM: `(doc.createTreeWalker as any)(..., null, false)`,
  `(globalThis.CSS as any).paintWorklet`, `(document as any).__defineGetter__`,
  `(top as any).singlefile`, `(Error as any).captureStackTrace`, `new (TextEncoder as any)("utf-8")`,
  `scrollingElement: any`, `screen: any`, `NativeImage: any`, `} as any` on hook replacements.

### G. Genuinely dynamic (~10)

`log(...args: any[])`, `warn`, `getClass(...args: any[])`, `decodeName(name: any)`, the template
`functions: Record<string, any>`, generated `peg$parse(options?: any)`, event `detail: any`.
Mostly `unknown`, or left alone where the value really is anything.

### H. Tests (432)

Stubs and partial DOM fakes cast with `as any`. Many become the source types once those exist. Last.

## Constraints that shape the design

- Fork of upstream single-file-core (upstream changes daily); keep diffs merge-friendly. Import
  blocks already conflict on merge (global-todo.md), so every `import type` line added is a small
  cost; ambient or colocated declarations may be cheaper.
- `strict: false`: no null errors, but property access on a union (`CssNode`) that lacks the member
  is still an error, so precise css-tree types will surface many places that need a narrower
  parameter type or a cast.
- Erasable syntax only; `declare` fields in classes; `import type` for type imports; functions
  pasted into archives take no casts (AGENTS.md).
- Expandos on css-tree nodes are runtime behaviour; the types must describe it, not change it.

## Plan (stages are also the commit boundaries)

1. Vendor declarations (A): copy the package `.d.ts` into vendor/ from the build scripts; declare the
   SingleFile expandos; fix what tsc then reports with the narrowest annotations.
2. Options (B): decide the split, write the type(s), apply to every `options: any`.
3. Capture-state maps and plumbing (C, D).
4. Records (E).
5. DOM looseness and dynamic (F, G).
6. Tests (H).

## Next steps, concretely

1. ~~Stage 1f, the processor helpers~~ (6a3753c) and ~~stage 3, the resource maps~~ (1a7ee80): done,
   see Status. What the helpers still hold is `options` (stage 2).
2. ~~**Stage 4, records, together with stage D's helper base**~~ (7867dd9, 4ab1da3, 3908c9d, see
   Status; left out of it: compression's page data, `pages` of compression-packager, `docContext`
   is done, `elementsInfo` is done). The original plan, kept for the record: PageData (what Processor.getPageData
   builds: title, filename, mimeType, content, comment, stats, hash?, manifest?, links?, plus
   AdditionalPageData, already in core/types.ts; single-file.ts later turns `content` into a byte
   array and compression adds archiveTime/tocContent, so decide whether those are PageData or a
   derived type), FrameData and the frame-tree messages, the manifest records in core/util.ts and
   core/index.ts (`ManifestEntry` replaces `manifestEntry?: any`; getManifest builds a frame
   manifest and the top-level one), preProcessDoc's result. Then declare on ProcessorHelperCommon
   every method the Processor calls (resolveStylesheets, resolveStylesheetElement,
   replaceStylesheets, processFrame, processScript, processWorklet, generateStylesheetContent,
   getAdditionalPageData, setMetaCSP, removeUnusedStylesheets; groupDuplicateFonts/Images with
   their parameters, since the base's no-op versions take none), with the archive helper's wider
   signatures and optional trailing parameters; have core/processor-helper.ts return
   `new () => ProcessorHelperCommon` (export the class as a type from the common module) and type
   `processorHelper` in SingleFileClass, Runner and Processor. Do not return the union of the two
   classes: a call on a union of methods with different arities fails (`processFrame` takes 3
   parameters inline and 6 in the archive). Stage D was deferred here precisely because the base
   declarations would have carried `pageData: any` and `frameData: any` until stage 4.
3. ~~**Stage 2, options**~~ (d35cda2, 30e3827, 615a7a2, see Status; the plan, kept for the
   record): `Config`, `CaptureContext`, `CaptureOptions`,
   `ContentFetchOptions`, `UtilOptions`, compression options; check `getFilteredOptions` and
   `onInitUserScript` against `keyof CaptureContext`. This removes the 132 `options: any` (counted
   after 3908c9d), including the 10 left in css-fonts-minifier.ts, the 8 in content-frame-tree.ts
   (where `FrameTreeMessage.options` is `unknown` until then) and most of what remains in the
   helpers and their base. `resizeImage` in processor-helper-common.ts already takes a `Pick`-like
   literal of the two fields it reads. CaptureContext's fields now have types to point at:
   `frames?: FrameData[] & { sessionId?: string }` (the frame tree's FrameTree alias, local to it
   so far), the DocData fields the Runner copies onto options, `manifestData?: ManifestData`,
   `manifestEntries?: ManifestEntry[]`, `doc`, `win: Window & typeof globalThis`.
   Compression's page data goes with it or right after: processors/compression/compression.ts's
   `process(pageData, options)` takes PageData plus `url`, `archiveTime` (which process itself
   writes), `tocContent` and `embeddedImage`/`embeddedPdf` from the options, and the extension's
   autosave.js and ui-editor.js feed it their own records too, so it is `PageData & {...}` or a
   type of its own; the `pages` of compression-packager.ts are the multi-page archive's page
   records (`url`, `title`, `originalUrls`), not PageData.
4. ~~**Stage 5, DOM looseness**~~ (5549606, 0535e9b, ed36454, f2527eb, see Status; the plan, kept for
   the record), the 88 sites listed under Inventory: the childNodes walks of
   html-minifier, html-serializer and core/index.ts take `Node`/`ChildNode` and narrow on nodeType
   (the minifier's modules each take a node; `(doc.createTreeWalker as any)(..., null, false)`
   passes a fourth argument old Safari wanted, so drop it or keep the cast); the two
   `setAttribute(..., index as any)` left in core/helper.ts become String(index), as the two done
   in this session; getResourcesInfo's element is a cast per tagName branch; FetchResponse.data
   and getFetchResponse's data are `string | Uint8Array` once the decoding is split from the
   buffer; the BatchRequest callbacks resolve with the record run() builds (`{ content,
   indexResource, contentType, extension }`) and addURL's options object is a Pick of
   ContentFetchOptions; the infobar's infoData is the record extractInfobarData builds;
   css-medias-alt-minifier's stylesheets are `Stylesheets`. Leave the archive-inlined functions
   (compression's getContent, the router, extract and display), the generated parser and the
   native replacements of content-hooks-frames-web (Decisions).
5. **Stage 6, tests** (483 -> 29, session 6): done but for test/capture/frame-tree-nested.ts and
   test/cascade (Inventory). For frame-tree-nested: a `WindowView` record for what the simulation
   posts to (`postMessage`, `stop`, plus what a viewer may read), `onMessage` taking the simulated
   message event with the cast at the addEventListener interception, `received` as the frame tree's
   messages (export `FrameTreeMessage` from content-frame-tree.ts then: the export added ahead of its
   use was removed as dead), `settle<T>` with the error apart
   from the value as frame-tree-settles.ts does, `summarize(frames: FrameData[])`, the two globals
   through Object.assign. For cascade: `send<T = unknown>`/`evaluate<T = unknown>` generics with the
   call sites naming the type (harness.ts annotates the results already), `params: object`,
   `Message.result: unknown`, `Pending.resolve: (result: unknown) => void`, the three page globals
   through Object.assign. Then the reviews of this session's range, if ai-code-reviews/
   2026-10-12-any-types-8/ holds findings not yet acted on (Status).

Each stage: edit, `npx tsc`, `npx oxlint <your files>`, `deno run --allow-read --allow-run
test/run.ts`, astra pass on the new comments (brief in ai-code-reviews/any-types/astra-brief-1e.md
is a template, with its STRICT LIMITS), commit with pathspecs, then the five reviews from a worktree
with `--base <your previous commit>` (the range will still hold the other sessions' commits).

## Decisions

Made after the consultations in ai-code-reviews/any-types/design-gpt-5.6-sol.md and
design-gpt-6.1-sol.md (brief: design-brief.md). Where the two disagreed, the choice and why:

- **Shared types live in a type-only module, `core/types.ts`, imported with `import type`** (5.6-sol).
  6.1-sol preferred an ambient `declare namespace` to add nothing to import blocks that conflict on
  upstream merges. The module matches the conventions AGENTS.md and oxlint already enforce, and an
  import-block conflict is a one-line resolution. Revisit if the merges get painful.
- **Vendor declarations are the package's own, copied by the build scripts**, never hand-written
  subsets (both). css-tree-build/build.js writes vendor/css-tree.d.ts from @eslint/css-tree's
  lib/index.d.ts, patching in the `Scope` node the fork parses but does not declare (same
  count-checked patch mechanism as the JS). The zip facade is still to do: the vendor bundle exports
  zip-core plus `initStream`, `readUint8Array`, `deflateRaw`, `inflateRaw`, and
  `Uint8ArrayWriter.getData()` is synchronous and exposes `offset` in the implementation, which the
  package declaration does not say and processors/compression/compression.ts relies on.
- **SingleFile's node expandos are declared by module augmentation in
  core/css-tree-augmentations.d.ts** (6.1-sol), keeping the vendor copy verbatim. Both consultants
  corrected the inventory: `order` is also written on `Declaration` nodes, and the import metadata
  lands on `StringNode` (quoted `@import "x"`) as well as `Url`. The same file adds `List.head`/
  `tail`, which the package documents but does not declare, and `parse()` overloads keyed on the
  `context` literal (5.6-sol), so most `parse(...)` calls need no cast.
- **Narrowing pattern** (both): annotate parameters at function boundaries; cast once where the
  producer fixes the node kind (`cssTree.find(...) as cssTree.Layer`, `clone(...) as Selector`);
  annotate `enter(node: cssTree.X)` in `walk` calls, since the package's `visit` does not narrow;
  accept `CssNode` in generic recursive helpers. Nothing in a function pasted into archives.
- **Order changed** (5.6-sol): shared state records (stylesheet maps, resources, frame and page
  data, manifests) before the options bag, so `CaptureOptions` never carries `Map<any, any>`
  placeholders; module-local contexts after; DOM looseness last; tests only as the source types
  force them. Smaller commits than one per stage (both).
- **Options** (both): `Config` (user settings) + `CaptureContext` (what the extension and the core
  write onto it) + `CaptureOptions extends Config, CaptureContext`, all optional, since
  `getPageData(options = {})` accepts partial input and the core applies no defaults. Separate
  `ContentFetchOptions` (util.getContent), `UtilOptions` (getInstance), compression options, and
  zip.js's own `ZipWriterConstructorOptions` etc. Check `getFilteredOptions` and `onInitUserScript`
  against `keyof CaptureContext` with a readonly key tuple, keeping their different policies.
- **BatchRequest**: `import type { BatchRequest } from "../index.ts"` in the helpers (6.1-sol);
  oxlint's import/no-cycle ignores type-only imports by default. 5.6-sol's structural
  `BatchRequestClient` interface would duplicate the contract.
- **Resources is generic in its fonts map** (`Resources<TFonts = ArchiveFonts | InlineFonts>`): the
  archive mode stores fonts as files like images, the inline mode maps each url() node to the URLs
  it was fetched from, and both go through the same Processor field and the same common code. Each
  helper names its own instantiation (`ArchiveResources`, `InlineResources`) and overrides the
  base's methods with it, which method bivariance allows; the common code sees the union and
  narrows once, in processFontDetails, with an `Array.isArray` guard that makes the inline mode's
  "no resource has this name" explicit.
- **Positive probes of StylesheetKey are type predicates** (`isImportKey` in processor-helper.ts):
  with `strict` off, neither `if (key.urlNode)` nor `key.urlNode !== undefined` removes a member
  whose field is typed `undefined` (truthiness keeps `undefined`, and comparisons to
  null/undefined narrow nothing without strictNullChecks). The negative probes `!key.urlNode` in
  the rules minifier do work. Likewise `isLinkElement` tells `HTMLLinkElement` from
  `HTMLStyleElement` where the code compared `tagName`.
- **FontSource records from the start**: getFontsDetails collected the `src` texts as strings and
  processFontDetails overwrote them with records in the same arrays, so `FontsDetails.fonts` had
  two value types over its life. Now getFontsDetails pushes `{ src }` and processFontDetails fills
  the rest in; the second `REGEXP_FONT_SRC` match it did was idempotent and is gone.
- **Hand-written declarations for vendored scripts without a package**: vendor/html-srcset-parser.d.ts
  (as vendor/css-font-property-parser.d.ts before it). The package rule applies to packages.
- **Stays `any` or becomes `unknown`** (both): generated modules/template-parser.ts, the native
  constructor/prototype replacements in content-hooks-frames-web.ts, partial DOM fakes in tests, the
  `zip` global inside archive-inlined functions. `log`/`warn` take `unknown[]`; `decodeName` takes a
  string; `getClass(...args)` takes a one-element tuple (6.1-sol: it consumes one util instance).

- **Options, as built** (session 4): `CaptureContext extends Partial<Omit<DocData,
  "markedElements" | "invalidElements">>` for what the Runner copies from preProcessDoc;
  `CaptureOptions = Config & CaptureContext`, a type alias since an empty interface extending two
  would trip the empty-interface rule; the two strip lists are `readonly (keyof CaptureOptions)[]`
  constants (USER_SCRIPT_OMITTED_OPTION_NAMES in core/helper.ts, TEMPLATE_OMITTED_OPTION_NAMES in
  modules/template-formatter.ts), so a renamed field fails tsc; normalizeOptions takes
  `LegacyCaptureOptions`, a mapped type over `DEPRECATED_OPTION_NAMES as const` giving each
  deprecated name its replacement's type, which the suites passing the old names needed. Config
  lists the settings the core reads, not the extension's whole DEFAULT_CONFIG: the extension-only
  keys never reach the core's code, and getManifestOptions iterates whatever is there.
  `imageQuality` is `number | string` because resizeImage calls Number() on it. The extension's
  `extensionScriptFiles`, `bookmarkFolders`, `originalUrl`, `profileName`, `keepFilename`, `taskId`,
  `tabId`, `tabIndex` and `frameId` are CaptureContext fields, since the core reads or strips them.
- **Compression's types live in processors/compression/compression.ts**, not core/types.ts:
  CompressionOptions (a Pick of CaptureOptions by PROCESS_OPTION_NAMES, now typed as keys of both,
  plus the tab, the packager's flag and buildArchive's retry state), ArchivePageData, ArchiveFile
  and ArchiveDirectory; the packager's in compression-packager.ts. They are the archive's concern
  and depend on the core's types one way. The embedded image and PDF are `Uint8Array` on
  CaptureOptions, as content.js sets them; the plain arrays of the extension's messages are a
  tolerance compression keeps (`new Uint8Array(options.embeddedImage)`), said on
  CompressionOptions rather than in the field types.
- **ProgressEvent declares its fields** (`declare type`, `detail: ProgressEventDetail`, the eight
  event names), since its constructor returns a plain object; onprogress is typed with it.
- **MinifierOptions and FontsOptions are local** to html-minifier.ts and css-fonts-minifier.ts:
  the first is the one attribute name the Processor passes, the second the capture options plus
  the custom properties the minifier collects first and reassigns onto its parameter.
- **DOM walks** (session 5): the DOM declarations do not narrow on `nodeType` (`Node.nodeType` is a
  `number`), so a walk over `childNodes` that reads element members either goes through a type
  predicate on the nodeType constant (html-minifier's `isElement`), casts once after the nodeType
  test (html-serializer's `serialize`), or iterates `children` when the non-element branches did
  nothing (core/index.ts's removeUnselectedElements, the inserted-paragraph search with
  `nextElementSibling`). A function narrowed by `tagName` casts once per branch into a named local
  (`getResourcesInfo`), which the typing then holds to its branch.
- **Fetched content is text or bytes, said at the source** (session 5): `FetchResponse<TData>`,
  and `getContent` has overloads: text without `asBinary` or with `inline: true`, bytes with
  `asBinary` and no `inline`, the union otherwise. `BatchRequest<TContent>` says what a request
  made with `asBinary` resolves with, the archive helper taking `BatchRequest<Uint8Array<ArrayBuffer>>`
  and the inline helper `BatchRequest<string>` (a data URI), as Resources does for its fonts; its
  addURL has overloads on `asBinary` too, so the Processor's MAFF metadata request is text. run()
  casts the content once, to TContent. Bytes are `Uint8Array<ArrayBuffer>` because TypeScript 7's
  Blob and SubtleCrypto take no `ArrayBufferLike`-backed view; `Resource.content` stays the wider
  `Uint8Array`, which the narrower one assigns to.
- **The infobar has its own option type** (session 5): `InfobarOptions` is CaptureOptions with
  `saveDate: Date | string`, since displayIcon feeds appendInfobar the data read back from a saved
  page's comment, whose date is text, with the display settings added; `InfobarData` is that data.
- **A stage's sequential tasks are typed synchronous** (session 5, after the reviews):
  `SyncProcessorAction` is the subset of `ProcessorAction` whose methods return no promise, STAGES
  declares `sequential: Task<SyncProcessorAction>[]`, and executeTask has an overload for it. With
  the return type no longer `any`, the un-awaited sequential call tripped no-floating-promises; a
  `void` would have hidden an async method slipping into a sequential list, the type rejects it.
- **A shadow root's adopted stylesheets are `unknown[]`** (session 5, after the reviews): the hook
  stores the raw argument of replace()/replaceSync(), so the entries are what the page passed;
  appendAdoptedStylesheets maps them through String(), as the browser converts the argument (null
  becomes "null", which join() used to drop), and removeDarkReaderStylesheets is generic over the
  entry type, so its typeof guard means something for the shadow roots and nothing for the
  document's own, which getStylesheetsContent serializes.

- **Tests, as typed** (session 6, the four choices asked of the user): every suite's `check` is
  `check<T>(label, actual: T, expected: T)`, so a comparison of two types fails tsc (none did), with
  `String()` around the generic values in the log line, which oxlint's restrict-template-expressions
  otherwise rejects. Fakes go onto the global with one `Object.assign(globalThis, {...})` per setup
  block, never `globalThis.X = Stub as any` (the idiom two suites already used). The four-line
  window/document/Document/MutationObserver block of the sfz-harness suites is
  test/sfz-harness/bare-globals.ts, imported first (dynamically where a suite wants a leaf loaded
  without it); test/capture/dom.ts casts happy-dom's window once, in `asDOM`, and `createWindow(url)`
  hands a suite the DOM-typed window and document and installs the window's element classes, so
  preProcessDoc and postProcessDoc take the pair uncast. A partial object handed to the core is cast
  once where it is built (`{} as Document`, `as unknown as Document`, `SizedElement`,
  `Partial<Util>` then `as Util`); a test subclass of the abstract helper base extends the base taken
  `as unknown as new () => Pick<ProcessorHelperCommon, ...>` of the members it drives, since the
  abstract flags survive a plain constructor cast and a Pick turns methods into properties the
  subclass may not redefine. The capture fetch serves `TestResource` records (an optional body, as
  a status alone is a fixture), capture() takes CaptureOptions and returns the page's string,
  refusing an archive. Where the typed options found fixture gaps, the data was fixed to the core's
  type (bytes parameters are `Uint8Array<ArrayBuffer>`, a mode is a ShadowRootMode), but not the
  used fonts: `UsedFont`'s stretch is optional, since selectFonts skips the stretch match without it
  and font-stretch-match.ts tests that path with a four-element entry, which the first version of
  580c9d5 had padded with "normal" (a value the core never produces) until all five reviewers said
  so; the fixtures are as they were. An option the core never had and a suite passes on purpose
  (compress-css-option, repeated-images with upstream's `replaceable` measurement) is spread in from
  a cast of just that option, with a comment saying so, so the rest of the literal stays checked. Two lint rules disagreed with honest types under `strict: false`:
  `Boolean(options && options.capture)` reads as a needless conversion once `options.capture` is
  typed boolean, so the stubs write `options?.capture ?? false`; a Prototype.js-style
  `Array.prototype.toJSON` joining `unknown[]` keeps its join() under a scoped
  eslint-disable-next-line, the repo's existing form. The three side-effect setup modules are
  allowed by import/no-unassigned-import in .oxlintrc.json.

## Found on the way

- Typing ManifestEntry reported two fields the inventory above missed: `getContent` in core/util.ts
  also records `contentType` and `charset` on the entry.
- `frameData.frameElement = frameElement` in core/index.ts's initializeProcessor is written and
  never read anywhere (FrameData declares it since the write is upstream's). `invalidElements` in
  preProcessDocAsDisplayed is created empty and nothing fills it, so postProcessDoc's placeholder
  replacement never runs; both are leftovers worth dropping when touching that code.
- With processFrame's return type known, oxlint reported the Processor's call of it as a floating
  promise: neither implementation awaited anything, so 3908c9d made both plain methods rather than
  add an await or a `void`.
- `getResourcesInfo` in core/helper.ts keeps `element: any`: it reads canvas, img, video, input,
  textarea, select and script members on one parameter narrowed by tagName, so typing it means a
  cast per branch (stage F).
- test/cascade/wpt-corpus.ts failed lang-003.html and lang-013.html once in a full run and passed
  alone right after; nothing in the typed code touches :lang(), so it looks timing-dependent.

- `resolveImportURLs` in core/lib/processor-helper.ts looked for a "Supports" node css-tree never
  emits: fixed in fc3eab1 with a suite.
- Rebuilding vendor/css-tree.js with `pnpm install` (no lockfile) in css-tree-build gives five
  minified-name differences from the checked-in file and an esbuild warning about
  ../tsconfig.json's `target: es2025`. The README's `npm ci` path pins esbuild by lockfile, which
  is probably the difference. Not chased; vendor/css-tree.d.ts does not depend on it. The `.d.ts`
  output should be added to the `git diff --exit-code` line of .github/workflows/vendor.yml.
- @eslint/css-tree 4.1.1's declarations omit the `Scope` node and `List.head`/`tail`: worth
  reporting upstream.
- Pre-existing, found by claude-opus-5-5 reviewing 84f1eec: both processor helpers find an
  `@import`'s url node with `cssTree.find(node, n => n.type == "Url") || find(... "String")` over the
  whole at-rule, so `@import "a.css" supports(background: url(x.png))` imports x.png instead of a.css
  and rewrites the condition. The url node is the prelude's first child; read that instead
  (processor-helper.ts resolveImportURLs, processor-helper-inline.ts resolveImportURLs). Not fixed
  here; a candidate for the Bugs list in global-todo.md.
- Typing core/index.ts's `util` as `Util` reported `util.ASYNC_SCRIPT_ATTRIBUTE_NAME`, which the
  instance never carried (core/helper.ts defines and exports it; getInstance never listed it), so
  processScripts compared against an attribute named "undefined" and the marker preProcessDoc puts
  on a script with the `async` property on but no plain attribute never restored `async`. Fixed in
  af3ca54 by exposing the constant; the case is rare since browsers reflect the property.
- In the inline mode, removeAlternativeFonts passes `resources.fonts` (url node to URL list) to
  processFontDetails as if it held named resources; `info.name` was undefined there and matched
  nothing unless `fontUrl` was null. Made explicit with the `Array.isArray` guard, same behaviour.
- `getAdditionalPageData` sorts entries with `Number(indexResource) - Number(otherIndexResource)`
  now, since its keys are `number | string` (frames use window ids) and the `every(typeof ==
  "number")` guard does not narrow the array.
- Two sfz-harness suites build a helper with a partial util stub; they now cast it `as Util`
  (font-face-composite.ts, import-supports-condition.ts).
- `testUnicodeRange` in modules/css-fonts-minifier.ts keeps `range: any[]`: it splits a string and
  then overwrites the parts with the parsed numbers in the same array. Typing it means separating
  the two, which is a small rewrite of upstream code; left for later.

- Session 4: the inline helper's resolveImportURLs wrote `options.inline = true` onto the capture
  options, which nothing reads there (util.getContent's fetch options are built per call), and the
  frame tree's cleanup passed `options: { sessionId }` to cleanupRequest, which reads only the
  session and window ids; both writes are gone (30e3827).
- The helpers' stylesheet fetches (getStylesheetContent, both resolveLinkStylesheetURLs) pass
  `frameId: options.frameId`, which the core never writes (the extension's "save frame" menu sets
  a numeric frame id), while the batch request and the attribute fetches pass `frameId:
  options.windowId`, the frame tree's string id. So a frame's stylesheets go through the page fetch
  and its other resources through a frame fetch that names the frame by the wrong id. Pre-existing
  and upstream's; whichever is right, the two should agree. CaptureContext declares
  `frameId?: number`, ContentFetchOptions and ResourceFetchInit `number | string`.
- With `strict` off, oxlint's no-unnecessary-type-conversion reports
  `Boolean(options.generatedDataURIs && options.generatedDataURIs.has(url))` in
  processor-helper.ts's testGeneratedDataURI once the field is typed, since TS types
  `object && boolean` as boolean; at runtime the field can be undefined. Left as is.
- The declarative shadow root attributes (shadowrootdelegatesfocus, shadowrootclonable,
  shadowrootserializable) were set from booleans; the guarded branches now write the "true" they
  produced. Browsers treat them as boolean attributes, by presence, so "" would do; the output
  stays as it was.
- test/cascade/wpt-corpus.ts failed lang-003.html once more in a full run and passed alone.

- Session 5: BatchRequest.run resolves `{ content, indexResource, contentType, extension }`, never a
  charset, yet two archive-helper sites destructured `charset` from it and passed it to toDataURI
  in the `contentType` position, which a Blob argument ignores anyway: dropped (0535e9b). The script
  and worklet requests of both helpers passed addURL `inline`, `charset`, the size limits, the frame
  id, the referrer, accept headers and timeout; addURL reads eight keys and run() takes the rest
  from the capture options, so none of it ever reached the fetch. Trimmed to the keys addURL reads
  (0535e9b). If a script's `charset` attribute should reach its fetch, the batch has to carry it: in
  the inline mode it would name the charset of the data URI. UTF8_CHARSET left both helpers with it.
- Session 5: testUnicodeRange in css-fonts-minifier.ts left a token with two or more dashes as the
  split strings, so the numeric compare never matched and the font could be dropped; now its bounds
  stay undefined and the token counts as matching, keeping the font, as the browser keeps a font
  whose unicode-range is invalid (f2527eb).
- Session 5: `(mutation.target as any).src` in the lazy loader reads the resolved `src` of whatever
  element's attribute changed, so its target is `Element & { src?: string }`, not an image.
- Session 5, from the reviews (both Claudes, each by running it): extractMaxLength in
  template-formatter.ts compared the length suffix's unit to "char" while the parser's lengthUnit is
  "ch", so `{page-title}[4ch]` truncated by bytes since upstream added it. Fixed: `unit == "ch"`,
  with `LengthData.unit: "ch" | null`, which makes the old comparison a type error; two checks in
  test/sfz-harness/filename-max-length.ts. Worth reporting upstream.
- Session 5, from the reviews: testUnicodeRange's `!start` guard was true for a range from U+0000,
  so Google Fonts' latin subset always passed the page-wide test (pre-existing, as `!range[0]`);
  and the function repeated parseUnicodeRanges token for token. Now it calls parseUnicodeRanges and
  treats a rejected token as covering everything; a face from U+0000 is tested like any other, two
  checks in test/sfz-harness/css-fonts-minifier.ts. testDrawnUnicodeRange and
  testReachableUnicodeRange still narrow a face with a rejected token to its valid tokens, where the
  browser would drop the descriptor and apply the face everywhere: the two tests disagree on a
  malformed descriptor (claude-fable-5-1), left as is.
- gpt-5.6-sol: compression.process's ArchivePageData leaves `resources` and `doctype` optional, so a
  typed caller passing only `content` compiles and then crashes at `Object.keys(pageData.resources)`
  or writes `undefined<html`. The optionality is PageData's, whose inline mode produces neither (its
  getAdditionalPageData returns `{}`), and process is only reached in the archive mode, where both
  are set. A stricter input needs PageData split by mode, since the Processor's return type does not
  know the helper; a cast at single-file.ts's one call would not even be allowed directly, the two
  types not overlapping enough. Left as is.

- Session 6, from typing the tests: `groupDuplicateImages` is a task name in STAGES, not an option
  the core reads, and `maxSizeDuplicateImages` and an image's `replaceable` are read by nothing
  either; test/capture/repeated-images.ts passes all three on purpose, as its header says, so that a
  merge bringing upstream's grouping back is noticed. `compressCSS` is likewise kept only so that
  settings carrying it stay valid. zip.js's declaration gives `getData` to FileEntry alone, while the
  runtime Entry class reads a directory record too, which pages-archive.ts relies on for its raw
  comparison. Ten used-font fixtures had four elements where the core always builds five
  (core/helper.ts's `[fontFamilyName, fontWeight, fontStyle, fontVariant, fontStretch]`); the fonts
  minifier skips the stretch match without one, and the type now says so; a stretch the core does
  build is a percentage, never "normal". The runner's NOT_SUITES list must name a new helper module
  (bare-globals.ts), or it runs as a suite. One check of cascade/wpt-corpus.ts
  (css/selectors/selectors-4/lang-003.html) failed once in a full run and passed alone: Chrome timing.

## Decided by the user

- af3ca54 stays: a script whose `async` was on in the original page is saved with `async`. The
  commit exposes ASYNC_SCRIPT_ATTRIBUTE_NAME on the util instance, which makes processScripts'
  marker branch run for the first time (upstream has read the constant from util since its first
  commit in May 2022 and has never defined it there, so upstream ships the dead branch). It
  affects only captures with blockScripts off, and in those only external scripts another script
  inserted (the force-async flag) without the plain attribute. test/capture/async-scripts.ts pins
  it. Worth reporting upstream as a one-line fix, so the fork and upstream converge.

- Mostly settled by upstream: `{options-text}` and `{options-json}` in a template serialized the
  capture's `password` into the saved page's infobar or its filename (claude-fable-5-1 on
  30e3827578c6). Upstream a3b84be42e17 (taken on 2026-12-05) leaves out every option whose name
  ends with password, token, secret or key, and the httpHeaders and browserCookies of the command
  line tool. A credential inside the value of another option still goes through (global-todo.md,
  "From the upstream merge of 5 December 2026").

## Working with the other models

- `codex exec -c model="gpt-5.6-sol" -c model_reasoning_effort="xhigh" - < brief.md > answer.md`
  for a consultation; the briefs and answers so far are in ai-code-reviews/any-types/.
- gpt-6-astra edits comments in place well, but it reads AGENTS.md and then follows its "commit and
  get reviewed" instructions: on the first pass it committed its comment changes with a bare message
  and started five reviews of that commit. Tell it explicitly: do not run git, do not commit, do not
  start reviews, only edit the listed comments. Files whose comments it rewrote get a
  `// Model-output: ChatGPT 6 Astra` header line.
- The other sessions also edit the same files: c044958 reshaped processAttribute while a scripted
  edit of the helpers was being prepared (the script failed on its exact-match assertion, which is
  the point of asserting), and 0f8098b changed processor-helper-inline.ts while it had uncommitted
  edits of this work in it. Check `git status` for others' modifications of a file before editing
  it, re-read right before scripted edits, and if a file holds both sessions' hunks, wait for the
  other commit or commit a blob built from HEAD plus one's own hunks.
- At least two other sessions work in this checkout at the same time, and the git index is shared:
  93131d8 swept in three of another session's files that were sitting staged. Commit with explicit
  pathspecs, `git commit -F message -- path...`, which commits those paths' working-tree content and
  ignores everything else staged, and look at `git diff --cached --stat` first. Never `git add -A`.
  Run `pnpm lint` and the suites on your own files, since theirs may be mid-change.
- The batch reviews of fea309a..84f1eec also flagged the other sessions' work: the lazy loader
  re-arming its force timer after the deadline (content-lazy-loader.ts, P1 for gpt-5.6-sol,
  reproduced by claude-fable-5-1) and the frame tree's new catch answering with an empty frame
  before the srcdoc fallback (content-frame-tree.ts). Passed on to single-file-core-91.

## Status

- fc3eab1: the archived `@import ... supports()` fix, with a suite. 6ca7a35: astra's comment pass.
- 84f1eec, stage 1a: css-tree declarations, augmentation, fallout.
- 6f1432b, stage 1b: the small CSS modules, core/types.ts with `CssNodeProbe`,
  vendor/css-media-query-parser.d.ts.
- Stage 1c, zip: zip-build/rollup.config.js writes vendor/zip/zip-upstream.d.ts (the package's
  index.d.ts) and vendor/zip/zip.d.ts (re-exports of exactly the bundle's values and all the types,
  plus zip-build/lib/zip-vendor.d.ts for deflateRaw/inflateRaw/initStream/readUint8Array and the
  synchronous Uint8ArrayWriter). vendor/css-tree.d.ts now carries a reference to
  core/css-tree-augmentations.d.ts so that a consumer importing the vendor module gets the
  augmentation too (gpt-6.1-sol's review finding). Committed after this line is written.
- 93131d8, stage 1c: the zip facade.
- Stage 1d (committed after this line): modules/css-fonts-minifier.ts typed with local records
  (DeclaredFont, FontsInfo, FontCandidate, FontSelection, CharacterBucket); core/types.ts gains
  StylesheetInfo, ImportKey, StylesheetKey, Stylesheets, UsedFont, UsedFontCharactersData;
  core/helper.ts's getStylesheetsInCascadeOrder and flatten (overloaded) typed;
  vendor/css-font-property-parser.d.ts hand-written. Pattern for "the declaration named X": a type
  predicate `(node): node is cssTree.Declaration => node.type == "Declaration" && node.property == X`
  in List.filter, which adds a harmless runtime type check; the import metadata on the first prelude
  child is reached with `as cssTree.Url`.
- Review fixes after the first batch (committed after 1d): license notices in the copied
  declarations, ScopePlain, a plain file name in TYPES_PATCH, Model-output headers on every file
  with model-written edits.
- 28dfd89 (1d) and 78efea6 (review fixes).
- b285a82, stage 1e: modules/css-rules-minifier.ts typed throughout: DocContext,
  ProcessingContext, SelectorItem/SelectorRef, SelectorData, ValueDeclaration, DeclarationItem,
  LayerPosition, QueryRoot are local interfaces; parseCss has overloads on its context constants;
  css-scope-prelude-parser.ts exports ScopePrelude/ScopePreludeSelector; css-selector-sanitizer.ts
  takes DocContext (type-only import back-edge). StylesheetKey's kinds declare each other's fields
  absent (`element`, `urlNode`, `nodeType`), so the probes type-check. One `any` stays: the write
  of the unused `element.matchingSelectors` expando (global-todo.md, Leftovers). Lesson: a
  partial check such as isImportRule must not be a type predicate, since the false branch then
  removes every at-rule from the union.
- Not started: processor-helper-common fonts (FontsDetails etc.), processor-helper*.ts (1f), then
  stages 2-6 (shared state records, options, core records, DOM, tests).
- Reviews of 84f1eec..78efea6 in ai-code-reviews/2026-10-12-any-types-2/: the typed ZipWriter made
  `pnpm lint` fail on two prototype captures in test/sfz-harness/format-rules.ts (fixed in
  85a0694); the rest concerns the other sessions' cascade suites, WPT corpus, Dark Reader and
  frame tree work. 8be2106 answers the Claude reviews of that batch: the drawn-characters tuple type
  is used at both ends, and the fonts minifier got its model headers.
- Reviews of 78efea6..b285a82 (ai-code-reviews/2026-10-12-any-types-3/): claude-fable-5-1 found
  that strip-types.js left the comments of erased declarations behind as orphaned lines in the
  bundles (nine of them above `export {` in css-rules-minifier), and that the sanitizer imported
  the whole DocContext for one field. Fixed in 72b4b8f: the stripper now takes the
  comment lines right above a declaration it erased along with it, keeping the comment block that
  heads the file (measured in the source, since the stripper collapses the blank line after an
  erased declaration), and the sanitizer takes `Pick<DocContext, "normalizedSelectorText">`. The
  other findings of that batch are about the cascade suites.
- 8be2106 and 72b4b8f are review follow-ups and were not sent through the five reviewers (AGENTS.md
  exempts those); 72b4b8f changes strip-types.js, a tool every bundle goes through, so a review of
  it alone would not be wasted.
- Commits of this session, in order: fc3eab1, 6ca7a35, 84f1eec, 6f1432b, 93131d8, 28dfd89,
  78efea6, 85a0694, b285a82, 8be2106, 72b4b8f.
- Second session (2026-10-12, Claude Fable 5.1), stage 1f and stage 3:
  - 6a3753c, stage 1f: the three processor helpers take css-tree node types, `Stylesheets`,
    `StylesheetInfo`, `FontSource[]` (new record in processor-helper-common.ts, with `FontsDetails`
    keyed by `Atrule`), `BatchRequest` (now `export type`d from core/index.ts), `Util` and
    `FetchResponse` (now exported from core/util.ts), `typeof import(...)` for the injected css-tree
    module, `SrcsetCandidate` from the new vendor/html-srcset-parser.d.ts; `isLinkElement` and
    `isImportKey` predicates; the inline helper's FontFaceInfo/FontFaceGroup/FontFamilyInfo typed.
    28 of the helpers' 79 `any`s.
  - af3ca54: the ASYNC_SCRIPT_ATTRIBUTE_NAME fix found by the types (see Found on the way).
  - 1a7ee80, stage 3: core/types.ts gains Resource, BinaryResource, StylesheetResource,
    FrameResource, WorkletResource, CssVariableResource, ArchiveFonts, InlineFonts,
    `Resources<TFonts>`, ResourceLists, AdditionalPageData; the Processor's stylesheets, styles,
    resources, fontTests and util typed; `resources`/fonts parameters of the helpers typed;
    getAdditionalPageData typed. core/index.ts 48 -> 43, the helpers 51 -> 38.
  - Reviews of c044958..1a7ee80 (the range also holds the other session's 0f8098b) in
    ai-code-reviews/2026-10-12-any-types-4/. On this work: processFontDetails rebuilt the fonts
    array per source (fixed in eee07ab: a name-to-content-type map built once, sources filled in
    place, the dead no-map branches gone), replaceStylesheets still compared tagName (eee07ab), the
    resource view's comment overclaimed for cssVariables (eee07ab), and af3ca54 is a real behaviour
    change for pages saved with scripts kept (see "For the user to decide"); test/capture/
    async-scripts.ts pins it (fe03327). Not acted on: an Astra header on core/index.ts
    (Astra edited nothing there). On the other session's 0f8098b, all five reviewers or four of
    them: the `ruleData.type == "Rule" || "DeclarationList"` gate in the inline processStyle also
    stops grouping url()s in @keyframes (processStylesheet hands the whole at-rule over) and @page,
    a size regression they confirmed by capture; claude-fable-5-1 suggests getValueValidity per
    declaration instead of the node-type gate. Pre-existing, found by the probes: a bare declaration
    in @scope is parsed as Raw and processStylesheet never fetches its url(). Both passed on here,
    not fixed.
  - HEAD at the time of writing (1513ec7) fails `pnpm check` with seven errors in
    core/lib/processor-helper-common.ts from the other session's d74c39f: in `cssTree.walk(..., {
    visit: "Raw", enter(node, ...) })` the test `declaration.value == node` narrows `node` to
    `Value | Raw`, after which `node.value` is an error, and `visit` does not narrow `node` to Raw
    (annotate `node: Raw` in the callback, as the Decisions say). Not from this work.
  - Opportunity (claude-opus-5-5): the "declaration named X" filter, `children.filter((node): node
    is Declaration => node.type == "Declaration" && node.property == X).tail`, appears six times
    across the helpers and the fonts minifier and builds a List each time; one shared
    `getLastDeclaration(children, name)` walking from the tail would replace them.
  - Astra briefs and answers: astra-brief-1f.md/astra-1f.md, astra-brief-3.md/astra-3.md.
  - Commits of this session, in order: 6a3753c, af3ca54, 1a7ee80, 9c7a3e8 (global-todo), eee07ab,
    fe03327. eee07ab and fe03327 answer the reviews and were not sent through another round.
- Third session (2026-10-12, Claude Fable 5.1), stage 4 with stage D's helper base, in three
  commits:
  - 7867dd9, the manifest: core/types.ts gains ManifestTiming, ManifestNavigation,
    ManifestEnvironment, ManifestData, ManifestEntry (outcome and fetchedBy as literal unions,
    checked against the util constants), ManifestFrame, Manifest (one type; a frame's holds only
    `frames`, so the rest is optional). core/util.ts's setters and FetchResponse, core/helper.ts's
    getManifestData/getTimingData, core/index.ts's getManifest (records built as typed literals,
    which moved the unconditional keys ahead of the conditional ones: cosmetic, the manifest is a
    fork feature serialized to JSON) and getManifestOptions's return.
  - 4ab1da3, the document records: CanvasInfo, ImageInfo, VideoInfo, ShadowRootInfo (all optional:
    filled after its tree is walked), FontFaceData, WorkletData, DocData, FrameData
    (`Partial<Omit<DocData, ...>>` plus windowId, document fields, `runner?: Runner`, now
    `export type`d from core/index.ts, and `frameElement`); core/helper.ts's local ElementsInfo,
    `usedFonts: Map<string, UsedFont>`; preProcessDoc takes `Window & typeof globalThis`, so the
    frame tree holds `const currentWindow = globalThis as Window & typeof globalThis` (the DOM
    declarations do not make globalThis a Window) and FrameElement.contentWindow is typed the same;
    the frame tree's Session, FrameTreeMessage, FrameTree; hooks-frames' requestPageData<T>. Five
    capture suites cast the happy-dom window `as any` next to their existing `document as any`.
  - 3908c9d, PageData and the helper base: PageData (Processor output) and CompressedPageData
    (single-file.ts's return once compressed; it narrows with Array.isArray now, not the option);
    ProcessorHelperCommon declares abstract every method the Processor calls, archive-mode
    parameters with the trailing ones optional (method bivariance and TypeScript's lax optionality
    let both modes override them); the base's two no-op group methods are gone (the inline helper
    states its own `groupDuplicateImages(): void {}`); getProcessorHelperClass returns
    `new () => ProcessorHelperCommon`; processorHelper typed in SingleFileClass, Runner, Processor.
  - a400e39: astra's comment pass (astra-brief-4.md/astra-4.md) and model headers.
  - Reviews of 30e63f5..a400e39 in ai-code-reviews/2026-10-12-any-types-5/ (the range also holds
    the other session's 3974615, 5af835c and 575a1bd). On this work, one finding, claude-fable-5-1:
    7867dd9 had changed the manifest's JSON key order (a frame's `resources` ahead of
    lastModified/navigation, `environment` after the frames array). Fixed in eb45b03: the optional
    fields are set in the literals, undefined when absent, which JSON leaves out as the conditional
    assignments did. All the other findings, from all five reviewers, are about 575a1bd (adopted
    stylesheets merged into the last <style>: unterminated comments or blocks and @namespace
    scope swallow or change the adopted rules, Dark Reader sheets skipped as merge targets even
    when kept, the merged style moved to the head by moveStylesInHead, or removed with an <object>
    fallback; Default-Style: an empty content, the last meta rather than the first, a meta after a
    titled sheet; isAcceptedRule's raw CSS.supports(selector()) false for `svg|a` and forgiving
    lists, `@function` missing from the prelude-ending list, hasNamespaceName duplicating the
    minifier's getNamespacePrefixes; LOSSY_CSS_TEXT missing `!important` longhands; the regex
    lookbehind in REGEXP_OUTER_WHITESPACE and old Safari; css-specificity's UA sniff;
    getCustomPropertyText parsing every custom property; an untitled alternate link never marked;
    disabled links kept with remote hrefs; a stale global-todo item). Passed on, not fixed here.
  - Commits of this session, in order: 7867dd9, 4ab1da3, 3908c9d, a400e39, eb45b03. eb45b03 answers the
    review and was not sent through another round.
- Reviews of fea309a..84f1eec are in ai-code-reviews/2026-10-12-any-types-1/. That range also holds
  eight commits by the other worker; astra's only finding (lazy-loader force timer rearming after
  the deadline, content-lazy-loader.ts) is about their 5e0aab0, not this work.
- Fourth session (2026-10-12, Claude Fable 5.1), stage 2 in three commits:
  - d35cda2: core/types.ts gains Config, CaptureContext, CaptureOptions, PageInfo, UpdatedResource,
    StylesheetReferrer (from processor-helper-common.ts), InlineStylesheet, FrameTree (from
    content-frame-tree.ts), ResourceFetch, ResourceFetchInit, ResourceResponse, UtilOptions,
    ContentFetchOptions; applied in core/index.ts (ProgressEvent and ProgressEventDetail exported
    as types), core/util.ts (the fetch path, getInstance, the wrappers' Stylesheets and minifier
    return types), core/helper.ts (NestingOptions exported, LegacyCaptureOptions, the user script
    list), core/processor-helper.ts, core/infobar.ts, single-file.ts (getPageData's win is
    `Window & typeof globalThis`, cast from globalThis as the frame tree does),
    single-file-infobar.ts, single-file-editor-helper.ts.
  - 30e3827: the three processor helpers, css-fonts-minifier (FontsOptions), html-minifier
    (MinifierOptions), template-formatter (the omitted names list), the lazy loader, the frame
    hooks and the frame tree; linkStylesheets are HTMLLinkElement[]; two dead writes removed
    (Found on the way); two suites' usedFonts typed.
  - 615a7a2: compression's CompressionOptions, ArchivePageData, ArchiveFile, ArchiveDirectory, the
    zip writer types (Uint8ArrayWriter declares `array` in zip-build/lib/zip-vendor.d.ts and in
    vendor/zip/zip.d.ts, kept identical by hand since the build concatenates the first into the
    second), the packager's ArchivedPage, PagesManifest, PagesArchiveOptions; single-file.ts builds
    the compressed result as a new record rather than mutating content under a union; the
    option-wiring and zip64 suites adapted. ../SingleFile's build.sh still builds.
  - Sources 227 -> 88, `options: any` 132 -> 1 (the generated parser); the 88 are listed under
    Inventory by kind, for stage 5.
  - Reviews of 6c7a6ee..6f2513a in ai-code-reviews/2026-10-12-any-types-6/ (the range also holds the
    other sessions' commits). On this work: getPageData's public types (the deprecated names, a
    Window), ReferrerPolicy at the fetch boundary, blockAudios and blockModels read as "block" + the
    resource type + "s", the manifest and archive name lists untyped, the template strip list letting
    the bookkeeping and the password through, two model headers (fixed in 911a0ed); the fetch
    adapters' response shape and the compression options' embedded bytes (fixed in 021bfa2:
    ResourceResponse needs only `headers.get` and an awaitable buffer, which is what fetchContent
    uses, and CompressionOptions declares the plain arrays the extension's messages make of the image
    and PDF, buildArchive turning the image into bytes once, unconditionally, so that TypeScript
    follows). Not acted on: a stricter input for compression.process (Found on the way); a shared
    copy-and-omit helper for the two strip lists. The findings on the other sessions' cascade work
    were theirs; 4eb47f6 took them.
  - 911a0ed and 021bfa2 answer the reviews and were not sent through another round.
- Fifth session (2026-10-12, Claude Fable 5.1), stage 5 in four commits:
  - 5549606: html-minifier's modules take `Node` with an `isElement` predicate, createTreeWalker
    without the legacy `null, false`; html-serializer's serialize casts per nodeType branch,
    serializeTextNode reads parentElement and the script's type attribute, getTagName takes
    `{ tagName?: string }`; core/index.ts's removeUnselectedElements walks `children`, the
    inserted-paragraph search `nextElementSibling`.
  - 0535e9b: FetchResponse<TData>, getFetchResponse with the buffer apart from the data, getContent
    overloads; BatchResponse, BatchRequestOptions, BatchRequest<TContent> with addURL overloads;
    the helpers' batch requests trimmed (Found on the way); getResourcesInfo per branch, String()
    around the attribute values it exposed, `new TextEncoder()`, digest and flatten.
  - ed36454: Task and ProcessorAction type STAGES; getClass's tuple; parseStylesheet overloads;
    removeIgnoredPreludeRules binds the at-rule, hasNamespaceName and isAcceptedRule typed,
    parseValue returns `Value | null`; the medias minifier's Stylesheets; InfobarData and
    InfobarOptions in core/infobar.ts, used by single-file-infobar.ts and the editor helper.
  - f2527eb: the lazy loader's mutation target and resolver, the frame tree's SingleFileWindow,
    LengthData in template-formatter, testUnicodeRange's bounds, the matchingSelectors expando
    removed (global-todo ticked).
  - Sources 87 -> 39, all remaining ones in the stay categories (Inventory). No astra pass: the new
    comments are few and short.
  - Reviews of ace89c4..83d36e5 in ai-code-reviews/2026-10-12-any-types-7/, run from a worktree with
    node_modules linked in. All five: typing executeTask's return made the un-awaited sequential
    call a no-floating-promises error, so `pnpm lint` failed at 83d36e5 (this session had run the
    full lint only after its second commit: run it after every commit). Both Claudes: the `[Nch]`
    unit bug, the U+0000 guard, core/infobar.ts's missing header, the editor helper's appendInfobar
    still taking CaptureOptions, the lazy loader's unguarded `src` write, the dead charset
    parameters, removeDarkReaderStylesheets's type against its comment. claude-opus-5-5 also: the
    archive processAttribute resizing a failed fetch's undefined content into "undefined",
    testUnicodeRange duplicating parseUnicodeRanges, the seven display options copied in three
    displayIcons, BatchRequest<TContent> being a claim nothing checks (method bivariance lets each
    helper narrow it), getClass's one-element tuple, compressJSONLD's cast against the serializer's
    getAttribute. claude-fable-5-1 also: the inline binary data URI dropping the response charset,
    hasNamespaceName's Boolean() now a lint warning, serializeTextNode testing SCRIPT twice.
  - Fixed in the follow-up commit (not re-reviewed, as AGENTS.md says): the sequential task types,
    `unit == "ch"`, testUnicodeRange over parseUnicodeRanges, the headers and the editor helper's
    InfobarOptions, `unknown[]` for the shadow roots' adopted sheets with the String() map and the
    generic filter, `!= null` in hasNamespaceName, one SCRIPT test in serializeTextNode,
    getAttribute("type") in compressJSONLD; the checks above. Passed to global-todo.md: the resize
    of undefined content, the lazy loader's "undefined" marker, the charset that never reaches a
    script's fetch (Bugs), the dead charset parameters (Leftovers). Not acted on: the displayIcon
    copies (an opportunity: one helper in core/infobar.ts taking the saved page's data and the
    capture options, used by both displayIcons and the editor), getClass's tuple (keeps upstream's
    `[util] = args` line), BatchRequest's type parameter (same shape as Resources<TFonts>; a cast per
    helper would say less).
- Sixth session (2026-10-12, Claude Fable 5.1), stage 6 in five commits, after asking the user the
  four questions recorded under Decisions ("Tests, as typed"):
  - 5225030: the 100 `check` helpers generic, 59 log lines through String().
  - 91413cf: test/sfz-harness/bare-globals.ts, imported by 13 suites; run.ts's NOT_SUITES and the
    README name it.
  - 9f328ef: the sfz-harness hook, timer, image and helper suites: Object.assign installs, typed
    stub members, fakes cast once where built, `Partial<Util>`, the helper subclasses' constructor
    types, getProcessorHelperClass called with its one argument; .oxlintrc.json allows the
    side-effect imports.
  - 61caf71: the compression suites' ArchivePageData/CompressionOptions/ArchiveFile (now exported
    from compression.ts), PagesArchiveOptions/ArchivedPage (exported from the packager), zip
    `Entry`/`FileEntry` with a `fileEntry()` lookup that refuses a directory, the fonts suite's
    UsedFontCharactersData, the ten missed counter reads of adopted-stylesheets-hook.
  - 580c9d5: test/capture: TestResource, CaptureOptions, PageData, FrameData in common.ts;
    single-file.ts types its `SingleFile` binding (`ReturnType<typeof core.getClass>`);
    dom.ts's `asDOM` and `createWindow`; the fixture fixes listed under Decisions; resource-bom.ts's
    dead `compressCSS: false` removed.
  - Tests 637 (other sessions had added suites since 483) -> 29. tsc, lint and the 118 suites pass
    after each commit.
  - Reviews of 7857c5e..580c9d5, run from a worktree, in ai-code-reviews/2026-10-12-any-types-8/.
    All but gpt-6.1-sol (nothing found): the padded used-font fixtures silenced font-stretch-match's
    missing-stretch case (P2 for both Codex models; claude-opus-5-5 reproduced it by mutating the
    minifier). The Claudes also: describeNode inserted under loadSavedPage's comment, the lazy loader
    suite's stub comment cut off from its block, font-face-composite's comment naming the recorder as
    the subject, createWindow's windows without the referrerPolicy reflection, eight files without the
    Fable header, capture()'s error naming captureArchive() for bytes capturePageData() gives, the
    unused FrameTreeMessage and PageResources exports, whole-literal `as CaptureOptions` casts, the
    counting btoa calling an outer `btoa`, two consecutive Object.assign calls, two `import type`
    lines from one module, test/capture/README.md still saying live documents cannot be tested. All
    fixed in the follow-up commit after 25b664d (UsedFont's stretch optional, fixtures restored, the
    fonts suite typed instead of cast, reflectReferrerPolicy applied per window, the rest as named);
    not re-reviewed, as AGENTS.md says.
  - Opportunities seen, not taken (reviewers): `SizedElement` and its fake-element factory are declared
    in both svg-image-size.ts and image-resize-larger.ts, and the StubImage/StubOffscreenCanvas pair in
    five suites; one shared module could hold them with the hook stubs below.
  - Opportunities seen, not taken: the four hook suites each declare the same StubDocument,
    CustomEvent and Event stubs and the same `screen`/`fetch` installs, which one shared
    test/sfz-harness/hook-stubs.ts could hold; the 100 `check` bodies are two shapes (`===` and
    JSON.stringify) with three failure counters, so one helper per common.ts returning a boolean
    would replace them, a sweep across 100 files best done when the other sessions are quiet;
    `no-extraneous-class` warns once on bare-globals.ts's empty Document class, where it warned
    twelve times before.

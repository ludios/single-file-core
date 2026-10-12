# To do

Found while converting single-file-core to TypeScript (October 2026) and in the reviews of that work. Nothing here has been fixed. Each item names the function rather than a line, since lines move.

## Bugs

- [x] **Lazy-load timers are never cancelled.** `setRegularTimeout` in processors/lazy/content/content-lazy-loader.ts stores the callback in `timeouts` instead of the id `setTimeout` returns, so `clearTimeout(timeouts.get(type))` there and in `clearRegularTimeout` cancels nothing. This matters without `browser.runtime` (single-file-cli, or the extension once `sendMessage` throws). Each image load then schedules one more `lazyLoadEnd`, so `loadDeferredContentEnd` is dispatched several times, possibly after the capture has started. Fix: store the timer id.
- [x] **indexedDB stays blocked.** In `onBlockStorageEnd` (processors/hooks/content/content-hooks-frames-web.ts), the `indexedDB` branch tests `if (!globalThis._singleFile_indexedDB)`, the inverse of the `localStorage` branch next to it. So `indexedDB` stays blocked after blocking ends, and when it was never blocked it gets deleted and set to `undefined`. Fix: invert the test.
- [x] **Inverted check in getLastSegment.** In `getLastSegment` (modules/template-formatter.ts), the second `if (!lastSegment)` calls `lastSegment.match(...)` on a falsy value, so it throws if that branch is ever reached. The condition was probably meant to be inverted. The `href` regex before it almost always matches, so this rarely shows.
- [x] **Style contents may be replaced with the wrong stylesheet.** `replaceStyleContents` (core/index.ts) looks the stylesheet up with `this.options.stylesheets[Number(styleIndex)]`, where `styleIndex` is the `forEach` index. The matching code elsewhere uses the index recorded in an attribute on the live page. The two agree only when the parsed copy has the same `<style>` elements in the same order as the live page. oxlint flags the `Number()` as a conversion that does nothing.
- [x] **`!removeFrames` is never read.** `executeTask` (core/index.ts) looks up `this.options[task.option]` with the `!` still in the name for options written as `"!removeFrames"`, so the value is always undefined. `resolveFrameURLs` and `processFrames` therefore run even when `removeFrames` is on. That's harmless today, because the frames are already gone by then.

## Unhandled promises

The lint pass marked these with `void` to satisfy no-floating-promises, which changes nothing. Handling them properly would change timing, so each needs a look:

- [x] **getAsync can hang.** `getAsync` (processors/frame-tree/content/content-frame-tree.ts) fires `initRequestAsync` without awaiting it. If `processFrames` or `getFrameData` throws inside it, the rejection is swallowed and `getAsync`'s promise never settles, so frame collection waits for the caller's timeout.
- [x] **lazy.process isn't awaited.** The frame tree's `onMessage` handler starts `lazy.process(...)` without awaiting it. Kept, with a comment saying why. `initRequestAsync` serializes the frame synchronously, while `lazy.process` stops at its first `await`, before `loadDeferredContentStart`, so a frame's snapshot never includes its deferred content; a same-origin frame is even serialized by its parent before it gets the message. Awaiting would not change that by itself, and could make the frame answer after the 10 s its parent waits once the request is acknowledged (`TIMEOUT_INIT_RESPONSE_MESSAGE`), since the loading has no upper bound: every image re-arms `maxTimeout`. Nested frames would also be asked only once their parent had finished. What a frame's deferred loading still does is in the next two items.
- [ ] **Frames interfere with the top window's deferred loading.** The background of ../SingleFile (src/lib/single-file/lazy/bg/lazy-timeout.js) sends `onTimeout` with `browser.tabs.sendMessage(tabId, ...)` and no `frameId`, so the lazy loader of every frame in the tab, the top window's included, runs its callback for every frame's timer of the same type: a frame's `loadTimeout` or `endTimeout` can end the top window's deferred loading early. Also, when the tab already has timers, a frame's timer map is created but never stored, so its timers cannot be cleared.
- [ ] **Frames stay zoomed out.** With `loadDeferredContentKeepZoomLevel`, `loadDeferredContentEnd(true)` leaves the zoom transform and the spoofed viewport size in place until `resetZoomLevel`, which only the top document receives, so a scrollable frame stays zoomed out after the capture. Found by reading the code, not measured.
- [x] **setIdleTimeout races.** In `setIdleTimeout` (content-lazy-loader.ts), `clearAsyncTimeout("loadTimeout")`, `clearAsyncTimeout("maxTimeout")` and `lazyLoadEnd(...)` are not awaited, although `deferForceLazyLoadEnd` awaits the same calls. In the extension `clearAsyncTimeout` is a round trip to the background, so a pending `loadTimeout` can fire while `lazyLoadEnd` runs and end deferred loading twice. Kept as it is: awaiting fixes nothing. Each `sendMessage` is issued synchronously, in call order, either way, and once the background has sent `onTimeout` no clear can call it back; awaiting would only issue the second clear and `lazyLoadEnd` later. Besides, this branch hardly ever has a `loadTimeout` armed: `loadingImages` is set before every `deferLazyLoadEnd` but the one in `onImageLoadedEvent`, and never reset. The hole is the next item.
- [ ] **A cleared lazy-load timer can still fire.** In the extension, `clearAsyncTimeout` (content-lazy-loader.ts) asks the background to clear the timer but keeps the local entry, so an `onTimeout` already on its way still runs the callback, and deferred loading can end twice, the second time possibly once the capture has started. Deleting the entry is not enough: a late notification would then take the timer of the same type set again, and the `pending` guard of `setAsyncTimeout` would be lost. It needs an id per registration in the messages, and `lazyLoadEnd` to end a run only once.
- [ ] **lazy.process can hang as getAsync did.** `triggerLazyLoading` gives `new Promise` an `async` executor, so an exception after its first `await` becomes an unhandled rejection and `process` never settles, and `getPageData` waits for ever. Nothing there is known to throw today.
- [x] **Two calls in getContent.** `getContent` (processors/compression/compression.ts) calls `extractDataFromDocument()` without handling its promise, twice. These carry whole-line `oxlint-disable` comments, because `void` would change the text pasted into archives. Not a bug: `extractDataFromDocument` catches whatever it does and settles `getContent`'s promise itself, so the promise it returns never rejects. The comments do not reach archives either, since `inlineFunction` removes whole-line comments.

## Leftovers

- [ ] **Dead parameters.** `getElementsInfo` (core/helper.ts) passes `adoptedStyleSheetsCache` down its recursion but never reads it; the shadow roots' adopted stylesheets now come from the page-world event. `getRulesTextContent` (modules/css-fonts-minifier.ts) does the same with `doc`. Both have `oxlint-disable-next-line oxc/only-used-in-recursion`. Remove the parameters and the comments.
- [ ] **Dead `internalSubset` branches.** `serialize` (core/helper.ts) and `getDoctypeString` in `display` (compression-display.ts) read `docType.internalSubset`, which the current DOM no longer has, so those branches never run. The one in `display` is pasted into archives.
- [ ] **Arguments the callees ignore:**
  - `new TextEncoder("utf-8")` in core/helper.ts.
  - `charset` passed as `toDataURI`'s `contentType` in core/lib/processor-helper.ts.
  - `createTreeWalker(..., null, false)`'s legacy fourth argument in modules/html-minifier.ts.
  - `getProcessorHelperClass(x, cssTree)` in test/sfz-harness/canvas-snapshot-resize.ts and resource-order.ts, called through `any`.
- [ ] **Unused expando.** `updateMatchingSelectors` (modules/css-rules-minifier.ts) writes an `element.matchingSelectors` expando that nothing reads.
- [ ] **Unused return value.** `process` in modules/css-fonts-minifier.ts returns stats that its only caller, `removeUnusedFonts`, throws away. Either drop the return value, or use it.

## Types

- [ ] **The processor helper is untyped where it's used.** `getProcessorHelperClass` (core/processor-helper.ts) returns `any`, so `core/index.ts` calls the processor helper unchecked, and the abstract methods of `ProcessorHelperCommon` are never checked there. Return the union of the two builders' return types.
- [ ] **Casts that hide number-to-string conversions.** Several `as unknown as string` and `as any` casts cover values the runtime converts to strings: a z-index set as a number in core/index.ts, numeric `setAttribute` values in core/helper.ts and core/lib/processor-helper-common.ts, and `parseInt(link.sizes)`. Pass strings instead, outside the functions pasted into pages.
- [ ] **Lint warnings.** oxlint reports 323 warnings from the copied suspicious and perf categories, mostly `no-shadow`, `consistent-return`, `prefer-set-has` and `consistent-function-scoping` in upstream code. Fix them or turn the noisiest off, so that new warnings stand out.

## Tooling

- [ ] **Experimental Node API.** strip-types.js depends on Node's experimental `module.stripTypeScriptTypes`. It prints an ExperimentalWarning on every ../SingleFile build, and nodejs/node#57744 proposes removing it. The suites use Deno's implementation of the same function. Pinning `amaro`, the stripper Node bundles, as a dependency would remove both the warning and the risk.
- [ ] **Duplicate type checking.** `"typeCheck": true` in .oxlintrc.json makes oxlint run the type check again, so `pnpm lint` repeats any error `pnpm check` reports. It's cheap with TypeScript 7, but redundant.
- [ ] **Repeated stripping in SingleFile.** ../SingleFile strips each core module once per bundle that includes it: about 95 transforms for 45 modules, about 0.1 s in all. Add a cache keyed by id if build time ever matters.
- [ ] **Re-printed code in the suites.** Deno re-prints TypeScript before running it, so the suites run a reformatted copy of the functions pasted into archives, and the size-sensitive suites measure that copy. inlined-functions checks the text that actually ships (it means the same once compacted), but not its size.
- [ ] **Copied compaction regexes.** inlined-functions copies `inlineFunction`'s and `getFixInvalidNestingSource`'s replacement chains as strings, and checks that the code still contains them. A harmless reformatting of those lines fails the suite. Exporting one compaction helper would let the suite call the real code.

## Decisions

- [ ] **Don't publish from this fork.** package.json `files` now lists `*.ts`, which Node won't load from node_modules (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING). Publishing would need a JavaScript build first.
- [ ] **SingleFile depends on the link.** ../SingleFile's `test/filename-replacement.test.js` imports `single-file-core/core/helper.ts`. That works only because the pnpm link resolves outside node_modules; a copied install, or `--preserve-symlinks`, breaks it.
- [ ] **clank-right.** Neither this repository nor ../SingleFile is in `~/.config/clank-right/projects.txt`, so template updates don't reach their AGENTS.md.
- [ ] **Review logs.** The review logs in ai-code-reviews/ (here and in ../SingleFile) are not committed.

## When merging upstream

- [ ] **Convert new upstream files.** A new upstream `.js` file under core/, modules/, processors/ or test/ has to be converted to `.ts`. The test runner fails on `.js` files in the suite directories, and imports of it need the `.ts` extension.
- [ ] **Import conflicts.** Upstream changes to import blocks conflict with the `.ts` specifiers.
- [ ] **New `/* global */` comments.** A new `/* global */` comment upstream needs a matching per-file `globals` entry in .oxlintrc.json, since oxlint doesn't read those comments and `no-undef` will flag the global.
- [ ] **Stats lines.** The fix to the fonts minifier's stats (`stats.rules.processed`) changes lines upstream may still edit.

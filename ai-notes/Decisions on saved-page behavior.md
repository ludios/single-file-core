# Decisions on saved-page behavior

The user made these decisions. Keep them through upstream merges and refactors.

## Saved scripts keep `async` (2026-10-12)

af3ca540fd23 exposes ASYNC_SCRIPT_ATTRIBUTE_NAME on the util instance. With it, processScripts (core/index.ts) restores `async` on a saved external script that preProcessDoc marked: one whose async property was on while its async attribute was missing or neither "" nor "async", typically a force-async script that another script inserted. Upstream has read that constant from util since its first commit (May 2022) without util defining it, so upstream's marker check never matches, and the fork differs only when blockScripts is off. Don't revert it or remove the marker clause; test/capture/async-scripts.ts pins it. Reporting the one-line fix upstream is an open option.

## Unread custom properties are pruned by default (2026-11-01)

Upstream 9e135fcdcafe added removeUnusedCustomProperties (modules/css-rules-minifier.ts, under removeUnusedStyles); it stays on in the product. `keepUnusedCustomProperties` (in CaptureContext, with no extension setting) skips it. The DEFAULT_OPTIONS of test/cascade/harness.ts set it, so that the strict runs still compare unread custom properties, including WPT result markers such as `--t1: PASS`; ALL_PASSES_OPTIONS prunes, and compares custom properties only through their readers. removeUnusedStyles in core/index.ts also skips the pass when the page recorded paint worklets, whose inputProperties read custom properties that no stylesheet reads through `var()`.

Fable had recommended keeping the pass with a relaxed probe, and Astra making it opt-in with a strict probe. The user chose this middle way, because a minifier bug that removed the only rule setting a marker would be invisible to a relaxed probe, and the harness is the fork's main defense of the minifier. Don't relax the probe for the default runs, and keep the gate when an upstream edit touches the `removeUnusedCustomProperties(...)` call in `process`.

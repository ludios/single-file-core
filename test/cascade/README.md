# Cascade harness

Tests that a saved page renders as the live page did, measured by the browser rather than modelled
by the test. The unused-styles pass in `modules/css-rules-minifier.ts` decides which declarations
win the cascade and deletes the rest, the HTML minifier and the hidden-element removal change the
DOM those declarations were matched against, and the `@import` inliner moves rules between sheets;
any of them disagreeing with the browser changes what a reader sees. The suites in
[`capture/`](../capture/README.md) pin what the pass should keep or remove on a parser DOM; these
run the real pipeline inside headless Chrome, which is what the extension does, and compare
computed styles before and after.

## The round trip

`harness.ts` drives it: a page is served from a loopback server (`server.ts`), loaded in a tab of
a headless Chrome driven over the DevTools protocol (`chrome.ts`, no driver library), measured by
`probe.ts`, saved by `single-file.ts` bundled into the page (`page-entry.ts`, with the page-world
hooks the extension injects), reopened in a second tab and measured again. The measurement is, for
every element that renders, a hash of its whole computed style and of its pseudo-elements'
(`::before`, `::after`, `::marker`, `::first-line`, `::first-letter`, `::placeholder`), and its box.
Elements are matched between the two pages by a `data-cascade` attribute the probe adds, since the
saved page can lose hidden elements and with them the positions of the rest. A failure prints the
properties that differ, the passes that take the blame (each switched off alone), and a directory
holding both pages.

The capture runs with the extension's default options (`DEFAULT_OPTIONS` in `harness.ts`), so what
the suites measure is what a user gets. The hidden-element removal and the HTML minifier are off by
default, so the cases about the DOM they change, the fuzzer findings and the random pages of odd
seeds run with every pass on (`ALL_PASSES_OPTIONS`).

Run them with Deno, from the repository root, through the runner:

```
deno run --allow-read --allow-run test/run.ts cascade
```

which grants this directory `--allow-run`, `--allow-net=127.0.0.1` and `--allow-write` on top of
the usual permissions. Or one suite at a time, with its case-name filters:

```
deno run --allow-read --allow-env --allow-run --allow-net --allow-write test/cascade/review-findings.ts F01
```

`CHROME` names another binary than `google-chrome`. Where there is no browser to start, a suite
prints one `SKIP` line and exits with success, which the runner reports as skipped rather than
passed; `wpt-corpus.ts` does the same without its checkout. A failing case leaves its pages in a
temporary directory named on its FAIL line; nothing else is written.

## The suites

| Script | What it covers |
|---|---|
| `review-findings.ts` | The cascade findings of the September 2026 review in `../SingleFile/ai-code-reviews/astra/`: F01 scope specificity and proximity, F02 layer order, F03 `revert-layer`, F04 invalid declarations with valid fallbacks, F05 the qualifiers of an inlined `@import`, F21 the empty attributes the HTML minifier removed. Each as the page it was demonstrated on and as the variants its regression note asks for. |
| `cascade-cases.ts` | The cascade as the browser sorts it, one page per rule, following `research-cascade-pitfalls.md` and carrying its identifiers: specificity of `:is()`, `:not()`, `:has()`, `:nth-child(of)`, `:-webkit-any()` and the clamp at 255; selector validity and forgiving lists; pseudo-elements as separate targets; shadow trees and the context step; nesting and the nested declarations rule; layers named, anonymous, nested, conditional and imported; the cascade keywords; `@scope` proximity and limits; importance, animations and presentational hints; declaration validity and custom properties; shorthands, aliases and logical property groups; conditional rules; which stylesheets apply; quirks mode; and the DOM changes a capture makes. |
| `fuzzer-findings.ts` | What `random-pages.ts` found, each page as it was shrunk, so that the finding stays pinned once the generator moves on. |
| `random-pages.ts` | Random pages from `generator.ts`: a DOM tree and stylesheets in which many rules compete on the same elements through layers, scopes, nesting, imports, conditional rules, inline styles, shorthands, logical properties, custom properties, cascade keywords, invalid values and hidden elements. A failing page is shrunk to the smallest page that still fails and printed as one line. `--seed=N --count=M` searches further than the fixed seeds the runner uses; the `KNOWN_BUGS` switches in `generator.ts` keep the constructs with a pending fix out of the pages. |
| `wpt-corpus.ts` | The web-platform-tests for the cascade, selectors, nesting, shadow trees and conditional rules, each taken through a round trip. The corpus is a sparse checkout next to this repository; the top of the file says how to get it. A test's own verdict is not read: a page the browser fails still has to be saved as it rendered. |
| `specificity-corpus.ts` | The specificity the pass computes against `specificity-corpus.json`: 578 selectors that nineteen calculators, engines and test suites assert a value for, each with the value Chrome computed for it. |

A case known to fail carries its reason and is reported as `KNOWN`; when it passes it fails, so
that the reason is removed with the fix. The reasons are collected in
[`ai-code-reviews/global-todo.md`](../../ai-code-reviews/global-todo.md).

## The tools

`chrome.ts`, `server.ts`, `probe.ts`, `harness.ts`, `common.ts`, `generator.ts` and
`page-entry.ts` assert nothing and are named in the `NOT_SUITES` list of [`test/run.ts`](../run.ts).
`research-cascade-pitfalls.md` is the catalogue the cases follow, with the spec sections, tests and
bugs in other tools each case comes from; `specificity-corpus.json` records the sources and
licenses of its selectors.

## What a computed-style diff cannot see

`:visited` styles, interaction states (`:hover`, `:focus`, `:checked` toggled later, the top
layer), other viewports and media, animations in flight, and a quirks page reopened in no-quirks
mode. Section 19 of the catalogue lists them; the WPT suite excludes the tests of these states by
name.

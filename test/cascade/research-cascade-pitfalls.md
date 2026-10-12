# Cascade pitfalls for an unused-CSS pruner: a test catalogue

Reference for the differential suite (computed styles in Chrome before capture vs. after reopening the
saved page). Each case is a minimal page on which a pruner that models the cascade even slightly
differently from the browser deletes or keeps the wrong declaration.

## Conventions

- Target element is `#t` unless stated; the property is `color` unless stated. **Green** is what the
  browser renders; red is what the "naive model" picks. The naive model is: collect every matching
  rule, compare `!important`, then inline-vs-rule, then specificity as written, then source order.
- A pruner breaks a case when it deletes the declaration the browser uses (because it believes
  another one wins), or deletes a rule it believes is unmatched/invalid when the browser applies
  it, or keeps/merges something the browser ignores in a way that changes the result after saving.
- `[C155]` means the case was run as written in Chrome 155.0.8059.39 on 2026-10-12 and gave the stated
  result: each case was loaded as a `blob:` URL into an iframe of a driver page run with
  `google-chrome --headless=new --virtual-time-budget=60000 --dump-dom`, and `getComputedStyle` (with the
  pseudo-element argument where stated, through `shadowRoot` for shadow targets) was read after load. `[spec]` means taken from the spec or WPT and not run;
  `[capture]` means the behaviour is plain selector matching on a DOM that the capture changes, so it
  only shows up end to end.
- Harness notes learned while verifying: an `iframe srcdoc` document is always in no-quirks mode
  (HTML "iframe srcdoc document"), so quirks cases must be loaded from a `blob:`/`data:` URL or a
  file; `data:text/css,...` URLs work for `@import` and `<link>`; `getComputedStyle` never exposes
  `:visited` styles, so visited-link cases need screenshots.

Spec shorthands: [C5] = https://drafts.csswg.org/css-cascade-5/, [C6] = https://drafts.csswg.org/css-cascade-6/,
[SEL4] = https://drafts.csswg.org/selectors-4/, [NEST] = https://drafts.csswg.org/css-nesting-1/,
[SHADOW] = https://drafts.csswg.org/css-shadow-1/ (css-scoping-1 and css-shadow-parts-1 were merged
into it), [LOGICAL] = https://drafts.csswg.org/css-logical-1/, [VARS] = https://drafts.csswg.org/css-variables-1/,
[WPT] = https://github.com/web-platform-tests/wpt/tree/master/.

## Cascade order in one place (current drafts)

From [C6 §3.1](https://drafts.csswg.org/css-cascade-6/#cascade-sort), descending precedence:

1. Origin and importance: transitions > UA `!important` > user `!important` > author `!important` >
   animations > (position-fallback origin, from `@position-try`, sits between animations and normal
   author, [anchor-position §6.4](https://drafts.csswg.org/css-anchor-position-1/#position-fallback-origin)) >
   normal author > author presentational hints ([C5 §6.5](https://drafts.csswg.org/css-cascade-5/#preshint)) >
   normal user > normal UA.
2. Context (shadow trees): normal, the outer tree wins; `!important`, the inner tree wins.
3. Element-attached styles (`style` attribute) beat rules of the same importance, in any layer.
4. Layers: normal, later layer wins and unlayered is last; `!important`, earlier layer wins and
   unlayered is first.
5. Specificity (as computed by Blink: `:is()`-like max for `:is/:not/:has` and the nesting `&`, components
   clamped at 255).
6. Scope proximity (fewest hops from the `@scope` root to the subject; unscoped = infinite).
7. Order of appearance (imports in place, sheets in "final CSS style sheets" order, adopted sheets
   after the tree's own sheets, style attributes after all sheets).

Only steps 1, 2 and 4 invert for `!important`; specificity, proximity and order do not
(SC-important-proximity below).

## 1. Specificity

Rules: [SEL4 §15](https://drafts.csswg.org/selectors-4/#specificity-rules). Blink's implementation
(`CSSSelector::SpecificityForOneSelector` in
[css_selector.cc](https://source.chromium.org/chromium/chromium/src/+/main:third_party/blink/renderer/core/css/css_selector.cc))
is the ground truth for Chrome and differs from a textbook model in the clamping and `:-webkit-any()` cases.

- **SP-is-max** `:is()` counts its most specific argument, not the one that matched.
  HTML `<p id=t class=c>x</p>`; CSS `:is(p, #nope) { color: green } p.c { color: red }` → green:
  `:is(p,#nope)` = (1,0,0) > (0,1,1). Matched-branch model picks red. [SEL4 §15] [C155]
- **SP-not-max** Same for `:not()` with a list. `<p id=t class="c d">`;
  `:not(.a, #b) { color: green } p.c.d { color: red }` → green ((1,0,0) > (0,2,1)). [SEL4 §15] [C155]
- **SP-not-complex** `:not(div p)` counts (0,0,2) even when it matches because there is no `div`.
  `<p id=t class=c>`; `p.c { color: red } p:not(div p) { color: green }` → **red**: (0,0,3) < (0,1,1).
  A model that counts only "the part that mattered" picks green. [SEL4 §15] [C155]
- **SP-has-max** `:has()` counts its most specific argument. `<div id=t class="c d"><span>x</span></div>`;
  `div:has(> span, #nope) { color: green } div.c.d { color: red }` → green ((1,0,1) > (0,2,1)). [C155]
- **SP-nth-of** `:nth-child(An+B of S)` = one pseudo-class + max(S); same for `:nth-last-child`.
  `<ul><li id=t class="a b c">x</li></ul>`; `li:nth-child(1 of .a, #nope) { color: green } li.a.b.c { color: red }`
  → green ((1,1,1) > (0,3,1)). `:nth-of-type()` takes no `of S` and is always (0,1,0). [SEL4 §15] [C155]
- **SP-where-zero** `p:where(#t, .c) { color: red } p { color: green }` on `<p id=t class=c>` → green
  (tie at (0,0,1), later wins). [C155]
- **SP-forgiving-invalid-zero** Invalid items inside a forgiving `:is()`/`:where()` list count zero.
  `<p id=t class=c>`; `:is(.c, #t:bogus) { color: red } p.c { color: green }` → green: `:is()` is (0,1,0),
  not (1,1,0). Source: [SEL4 §16.1](https://drafts.csswg.org/selectors-4/#forgiving-selector)
  ("must be treated as having zero specificity"). [C155]
- **SP-webkit-any** Blink gives `:-webkit-any(...)` a flat (0,1,0) whatever its argument (`case kPseudoAny`
  falls to `kClassLikeSpecificity`). `<p id=t class=c>`; `:-webkit-any(#t) { color: red } p.c { color: green }`
  → green. A model that treats it as an `:is()` alias picks red. [C155]
- **SP-clamp-255** Blink clamps each component at 255 (base-256 packing, "Clamp each component to its max
  in the case of overflow"); [SEL4 §15](https://drafts.csswg.org/selectors-4/#specificity-rules) allows
  clamping. `<p id=t class=a>`; CSS = 300 × `.a` `{ color: red }` then 256 × `.a` `{ color: green }` → green
  (both (0,255,0), later wins). Unbounded integers pick red. [C155]
- **SP-clamp-no-carry** Clamping never carries into the next component: `#t { color: green }` then
  256 × `.a` `{ color: red }` → green. (Engines that packed specificity without clamping used to let 256 classes beat an id.) [C155]
- **SP-root-vs-html** `:root { color: green } html { color: red }` → green ((0,1,0) vs (0,0,1)). The
  universal selector and combinators add nothing (`* > * p` = `p` = (0,0,1); `*.c` = `.c`). [C155]
- **SP-attr-id** `#t { color: green } [id=t][id=t][id=t] { color: red }` → green: attribute selectors
  are (0,1,0) each, even on `id`. [C155]
- **SP-ns-prefix** `@namespace h url(http://www.w3.org/1999/xhtml); h|p { color: red } p { color: green }`
  → green: namespace prefixes add nothing. [C155]
- **SP-nested-relative** `.a { > .b { color: green } } .x.b { color: red }` on
  `<div class=a><p id=t class="b x">` → **red**: the nested rule is `& > .b` = (0,2,0), a tie, and the
  later rule wins; swap the two rules and it is green. A model that gives relative nested selectors only
  their own specificity (0,1,0) gets the swapped order wrong. [NEST §3.1](https://drafts.csswg.org/css-nesting-1/#syntax)
  ("include the specificity of their implied nesting selector") [C155]
- Specificity of nesting, `@scope`, shadow and pseudo-element selectors: see NE-*, SC-*, SH-*, PE-*.

## 2. Selector validity: what makes the browser drop a rule (or not)

[SEL4 §3.9](https://drafts.csswg.org/selectors-4/#invalid): one invalid selector invalidates the whole
selector list of a style rule. Forgiving parsing applies only inside `:is()`/`:where()`. A pruner that
keeps (or drops) a rule the browser drops (or keeps) misjudges which declaration wins.

- **SV-list-one-invalid** `p { color: green } p, p:bogus { color: red }` → green. [C155]
- **SV-moz-selection** The classic: `p { color: green } p, ::-moz-selection { color: red }` → green in
  Chrome (the whole rule is dropped). A pruner that strips or ignores unknown vendor pseudos before matching
  sees `p` matched by the later rule and deletes `p { color: green }`. [C155]
- **SV-moz-any** `p { color: green } p, :-moz-any(p) { color: red }` → green. [C155]
- **SV-webkit-unknown-pe-valid** Unknown `::-webkit-*` pseudo-elements are valid at parse time and match
  nothing ([SEL4 App. B](https://drafts.csswg.org/selectors-4/#compat)). `p { color: red } p, ::-webkit-bogus { color: green }`
  → green: the list survives. A pruner that treats the rule as invalid deletes the green rule. [C155]
- **SV-webkit-functional-invalid** …but functional ones are not: `p { color: green } p, ::-webkit-bogus(x) { color: red }`
  → green. [C155]
- **SV-is-forgiving** `p.c { color: red } p:is(.c, :bogus) { color: green }` on `<p id=t class=c>` → green:
  `:is()` drops `:bogus` and keeps the rule, (0,1,1), later. [C155]
- **SV-is-pseudo-element** `p { color: red } p, p:is(::before) { color: green }` → green: `:is(::before)`
  is valid and empty, so the list survives. [C155]
- **SV-is-unknown-list** `p { color: red } p, :is(:bogus) { color: green }` → green. [C155]
- **SV-legacy-colon-only-four** The single-colon form exists only for `:before`, `:after`, `:first-line`,
  `:first-letter`: `p { color: green } p, p:selection { color: red }` → green (`:selection`, `:marker`,
  `:placeholder` are invalid pseudo-classes and drop the list). [C155]
- **SV-has-unforgiving** `:has()` is no longer forgiving ([csswg#7676](https://github.com/w3c/csswg-drafts/issues/7676),
  SEL4 changes): `p { color: green } p:has(span, :bogus) { color: red }` → green. [C155]
- **SV-nth-of-unforgiving** Same for the `of S` argument: `li { color: green } li:nth-child(1 of .a, :bogus) { color: red }`
  → green. [C155]
- **SV-has-nested** `:has()` inside `:has()` is invalid: `p { color: green } p:has(:has(span)) { color: red }`
  → green. [C155]
- **SV-has-pseudo-element** `p { color: green } p:has(::before) { color: red }` → green. [C155]
- **SV-lang-string** Selectors 4 allows `:lang("de")` and wildcard ranges `:lang("*-CH")`, but Chrome 155
  rejects the string form: `p { color: green } p, :lang("de") { color: red }` on `<p id=t lang=de>` → green
  (whole rule dropped). `:lang("*-CH")` and `:lang(\*-CH)` do not match `lang=de-CH` either; `:lang(de)`
  does (prefix match). A pruner using its own `:lang` matcher, or a spec-faithful one, diverges from Chrome.
  [SEL4 :lang](https://drafts.csswg.org/selectors-4/#the-lang-pseudo) [C155]
- **SV-part-then-class** Only some pseudo-classes may follow `::part()`; `#h::part(p):not(.zz)` is invalid.
  Outer `#h::part(p) { color: green } #h::part(p):not(.zz) { color: red }` on a shadow `<span part=p>` →
  green. [SHADOW §5.4](https://drafts.csswg.org/css-shadow-1/#part) [C155]
- **SV-nesting-type-after-amp** `&p` is invalid (type selector must come first; [csswg#8662](https://github.com/w3c/csswg-drafts/issues/8662)):
  `p { color: green; &p { color: red } }` → green. Sass-style concatenation or "`&p` = `& p`" both go wrong. [C155]
- **SV-undeclared-ns** `p { color: green } x|p { color: red }` (no `@namespace x`) → green. [C155]
- **SV-attr-flags** `[data-x="ABC" i]` matches `data-x=abc`; `[data-x="ABC" s]` does not. Also HTML makes
  some attribute values case-insensitive in selectors without a flag: `[type="CHECKBOX"]` matches
  `<input type=checkbox>` ([HTML §4.16.2](https://html.spec.whatwg.org/multipage/semantics-other.html#case-sensitivity-of-selectors)).
  Each verified as green-wins. [C155]
- **SV-scope-prelude** `<scope-start>`/`<scope-end>` are unforgiving ([csswg#10042](https://github.com/w3c/csswg-drafts/issues/10042)):
  `p { color: green } @scope (.a, :bogus) { p { color: red } }` → green, same with `to (.b, :bogus)`;
  pseudo-elements in the prelude are invalid too: `@scope (p::before) { :scope { color: red } }` → ignored. [C155]

## 3. Pseudo-elements are separate cascade targets

- **PE-first-letter** `<p id=t>x</p>`; `#t::first-letter { color: green } p { color: green } #t { color: red }`
  → the letter is green, the element red. A model that folds `::first-letter` rules onto the element
  (e.g. by stripping the pseudo-element before `querySelectorAll`) compares `(1,0,1)` against `#t` and
  deletes the wrong one. [C155]
- **PE-before-not-element** `p { color: green } #t::before { content: 'x'; color: red }` → `p` stays green;
  the `#t::before` rule must not "beat" `p { color }` for the element itself. [C155]
- **PE-legacy-colon-same-target** `:before`, `:after`, `:first-line`, `:first-letter` are the same
  pseudo-elements as the `::` forms, specificity (0,0,1) for the pseudo part ([SEL4 changes, csswg#8122](https://github.com/w3c/csswg-drafts/issues/8122)).
  `#t::before { content:'x'; color: red } p:before { color: blue } p#t:before { color: green }` →
  `::before` is green. [C155]
- **PE-legacy-colon-order** `p:first-letter { color: red } p::first-letter { color: green }` → green: one
  target, equal specificity (0,0,2), later wins. A model that scores `:first-letter` as a pseudo-class
  ((0,1,1)) keeps red and deletes green. [C155]
- **PE-amp-in-pseudo-rule** An explicit `& {}` inside a pseudo-element rule matches nothing (`&` cannot
  represent pseudo-elements), although the CSSOM keeps it: `#t::before { content: "x"; padding-left: 1em; & { padding-left: 3px } }`
  → `::before` padding 16px. A model that applies `& {}` to the `::before` deletes `1em`. [C155]
- **PE-nested-decls-pseudo** Bare declarations in a nested group rule apply to the parent's pseudo-element
  (an explicit `&` could not): `#t::before { content:'x'; color: red; @media all { color: green } }` →
  `::before` green. [NEST §5](https://drafts.csswg.org/css-nesting-1/#nested-declarations-rule) [C155]
- **PE-legacy-aliases** Some pseudo-elements have legacy aliases that share one cascade:
  `input::placeholder { color: red } input::-webkit-input-placeholder { color: green }` → placeholder green;
  same for `::-webkit-file-upload-button` = `::file-selector-button`. Keying pseudo-elements by name keeps
  both (safe); a model that keeps the "standard" one and drops the vendor one as redundant picks red. [C155]
- **PE-first-line** `p::first-line { color: green } #t { color: red }` → first line green. [C155]
- **PE-marker** `::marker` is its own target with a property whitelist ([css-pseudo-4](https://drafts.csswg.org/css-pseudo-4/#marker-pseudo));
  `li { color: green } li::marker { color: inherit }` → marker green via inheritance from the `li`, so the
  `li` rule must survive even if every `li` text node is otherwise styled. [C155]
- **PE-placeholder** `input { color: red } input::placeholder { color: green }` → placeholder green. [C155]
- **PE-selection-highlight-inheritance** Highlight pseudos inherit from the parent's highlight, not from
  the originating element: `div::selection { color: green } p { color: red }` on `<div><p id=t>` →
  `getComputedStyle(t, '::selection').color` green. [css-pseudo-4 highlight cascade](https://drafts.csswg.org/css-pseudo-4/#highlight-cascade) [C155]

## 4. Shadow DOM: the "Context" step beats specificity, layers and even the style attribute

[C6 §3.1 Context](https://drafts.csswg.org/css-cascade-6/#cascade-sort): normal declarations from the
outer tree win over the inner tree's; `!important` from the inner tree wins. Each tree has its own
stylesheets, layer order and specificity space. Shadow trees below use declarative shadow DOM
(`<template shadowrootmode=open>`).

- **SH-host-arg-spec** `:host` is (0,1,0); `:host(X)` is (0,1,0) + spec(X) (unlike `:is()`); same for
  `:host-context(X)`. Shadow CSS `:host(.x) { color: green } :host { color: red }` on host `<div class=x>`
  → green. [SHADOW §3.2.3](https://drafts.csswg.org/css-shadow-1/#host-selector) [C155]
- **SH-outer-beats-host** Document `div { color: green }`; shadow `:host(#h.x.x.x) { color: red }` → host
  is green regardless of specificity. [C155]
- **SH-host-important** Document `#h { color: red !important }`; shadow `:host { color: green !important }`
  → green (inner wins for important). [C155]
- **SH-host-vs-style-attr** `<div id=h style="color: green">` + shadow `:host { color: red }` → green
  (the host's style attribute belongs to the outer tree). [C155]
- **SH-host-important-vs-inline** Shadow `:host { color: green !important }` beats the host's own
  `style="color: red !important"`: for `!important`, Context (inner wins) is sorted before element-attached
  styles. [C155]
- **SH-outer-beats-slotted** Document `span { color: green }`; shadow `::slotted(span#t.a.a) { color: red }`
  → slotted span green. `::slotted(X)` is (0,0,1) + spec(X). [SHADOW §3.2.4](https://drafts.csswg.org/css-shadow-1/#slotted-pseudo) [C155]
- **SH-slotted-important** Document `#t { color: red !important }`; shadow `::slotted(span) { color: green !important }`
  → green. [C155]
- **SH-slotted-spec** Shadow `::slotted(.a) { color: green } ::slotted(*) { color: red }` → green. [C155]
- **SH-part-outer-wins** Document `#h::part(p) { color: green }`; shadow `#t.a.a.a { color: red }` on
  `<span id=t class=a part=p>` → green. [C155]
- **SH-part-beats-inline-style** Document `#h::part(p) { color: green }`; the part element has
  `style="color: red"` → **green**: Context is sorted before element-attached styles, so an outer
  `::part()` rule beats the inner element's own style attribute. "Inline always wins" is wrong here. [C155]
- **SH-part-inner-important** Document `#h::part(p) { color: red !important }`; shadow
  `span { color: green !important }` (or the part's `style="color: green !important"`) → green. [C155]
- **SH-doc-rules-dont-enter** Document `#h span { color: red } span { color: red }`; shadow `span { color: green }`
  → green: document selectors never match inside the shadow tree. A pruner that matches document rules
  with a deep query (or against a flattened serialization) deletes the shadow rule. [C155]
- **SH-inherit-from-slot** Slotted light-DOM children inherit from the `<slot>`, not from the host:
  document `#h { color: red }`; shadow `slot { color: green }` → slotted span green. A pruner deleting
  `slot { color }` as "matching nothing visible" breaks it. [SHADOW §4.1.1](https://drafts.csswg.org/css-shadow-1/#slots-in-shadow-tree) [C155]
- **SH-host-context** `<section class=dark><div id=h>`; shadow `:host-context(.dark) { color: green } :host(div) { color: red }`
  → green ((0,2,0) vs (0,1,1)). [C155]
- **SH-layers-per-tree** Document `@layer b, a;`; shadow `@layer a { span { color: red } } @layer b { span { color: green } }`
  → green: layer order is per tree ([C5 §6.4.3 note](https://drafts.csswg.org/css-cascade-5/#layer-ordering)). [C155]
- **SH-revert-layer-to-host** Document `#h { color: red; color: revert-layer }`; shadow `:host { color: green }`
  → green: reverting out of the outer context lands on the inner `:host` rule
  ([WPT css-cascade/revert-layer-004.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-cascade/revert-layer-004.html),
  also -013 and -014 for `:host` layers and slotted). A pruner that deletes `:host { color }` because the
  outer rule "wins" breaks it. [C155]
- **SH-part-revert** `#h::part(p) { color: revert }` reverts past the *inner* tree's author rules too (to UA:
  black), while `#h::part(p) { color: revert-layer }` with no outer layers falls back to the inner tree's
  `span { color: green }` → green. [C155]
- **SH-names-tree-scoped** Name-defining rules are tree-scoped in Chrome: a shadow `span { animation: k … }`
  does not see a document-level `@keyframes k` (no animation; stays red), whereas an outer
  `#h::part(p) { animation: k … }` uses the *outer* `k` even when the shadow tree defines its own `k`
  (→ green). `@property` inside a shadow root is ignored. A pruner that matches keyframe names globally keeps
  or drops the wrong `@keyframes`. [csswg#10540](https://github.com/w3c/csswg-drafts/issues/10540),
  [Chrome: CSS names and shadow DOM](https://developer.chrome.com/docs/css-ui/css-names) [C155]
- **SH-adopted-after** Adopted sheets come after the tree's `<style>` elements:
  shadow `<style>span { color: red }</style>` + `shadowRoot.adoptedStyleSheets = [sheet("span { color: green }")]`
  → green; same for `document.adoptedStyleSheets` vs a `<style>` appended later → adopted still wins.
  Serializing adopted sheets as `<style>` elements placed first flips the result.
  [CSSOM "document or shadow root CSS style sheets"](https://drafts.csswg.org/cssom/#documentorshadowroot-document-or-shadow-root-css-style-sheets) [C155]

## 5. CSS nesting

[NEST](https://drafts.csswg.org/css-nesting-1/). `&` desugars to `:is(<parent list>)` for matching and
specificity, but declarations placed after nested rules become *nested declarations rules* with the
parent's per-selector ("top-level") specificity ([csswg#10234](https://github.com/w3c/csswg-drafts/issues/10234),
earlier [#8738](https://github.com/w3c/csswg-drafts/issues/8738)), and nested rules count as coming after
their parent.

- **NE-amp-is-max** Spec example: `#a, b { & c { color: green } } .foo c { color: red }` on
  `<b class=foo><c id=t>` → green: `&` = max(#a, b) = (1,0,0), so `& c` = (1,0,1). Expanding to
  `#a c, b c` (pre-processor style) gives (0,0,2) and picks red. [NEST §4](https://drafts.csswg.org/css-nesting-1/#nest-selector) [C155]
- **NE-amp-excludes-pseudo** `&` cannot represent pseudo-elements, and Blink leaves pseudo-element
  selectors out of `&`'s specificity (`IsAllowedInParentPseudo`): `#x::before, .b { & span { color: red } } .c span { color: green }`
  on `<div class="b c"><span id=t>` → green (`&` = (0,1,0), tie, later wins). Max over the whole
  list ((1,0,1)) picks red. [C155]
- **NE-trailing-decls-spec** `#nomatch, .c { color: red; & { color: green } color: red; }` on `<p id=t class=c>`
  → green: the explicit `& {}` has `:is(#nomatch,.c)` = (1,0,0); the trailing `color: red` is a nested
  declarations rule with the specificity of the selector that matched, `.c` = (0,1,0).
  [WPT css-nesting/nested-declarations-matching.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-nesting/nested-declarations-matching.html) [C155]
- **NE-trailing-order** `p { color: red; & { color: red } color: green; }` → green. Hoisting all of a
  rule's declarations before its nested rules (the original spec behaviour, and what many tools still do)
  picks red. [NEST §3.4](https://drafts.csswg.org/css-nesting-1/#mixing) [C155]
- **NE-nested-after-parent** `p { & { color: green } color: red; }` → **red** (trailing declaration
  comes after the nested rule); `p { color: red; & { color: green } }` → green (nested rule after its
  parent's leading declarations, equal specificity). [C155]
- **NE-where-amp** `p { color: green; :where(&) { color: red } }` → green ((0,0,1) vs (0,0,0)). [C155]
- **NE-media-bare-decls** `#nomatch, .c { color: red; @media all { color: red; } color: green; }` → green:
  bare declarations in a nested `@media` also get top-level per-selector specificity. [WPT nested-declarations-matching.html] [C155]
- **NE-nested-scope-decls** `.c { div:where(&) { color: green } @scope (&) { color: red } }` on
  `<div id=t class=c>` → green: bare declarations directly in a nested `@scope` behave like
  `:where(:scope)` = (0,0,0). [C6 §3.5.6](https://drafts.csswg.org/css-cascade-6/#scoped-declarations) [C155]
- **NE-top-level-amp** Outside any style rule `&` means `:scope` (= `:root` in a document sheet) with
  zero specificity: `& { color: red } :where(&) { color: green }` → `html` green.
  [WPT css-nesting/top-level-parent-pseudo-specificity.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-nesting/top-level-parent-pseudo-specificity.html)
  [C155]. A pruner that calls `element.querySelectorAll()` with a selector containing a top-level `&`
  gets `:scope` = that element, not the root.
- **NE-relative** `.a { > span { color: green } } span { color: red }` → green; `.a { + span { … } }`
  is `.a + span` (relative to `&`). [C155]
- **NE-amp-not-first** `&` can sit anywhere in a nested selector: `.b .a { color: red } .a { .b & { color: green } }`
  on `<div class=b><p id=t class=a>` → green (`.b &` = `.b :is(.a)` = (0,2,0), tie, later wins). A model that
  always prepends the parent (`.a .b`) finds the nested rule unmatched and deletes it. [C155]
- **NE-layer-statement-ignored** Only rules that contain style rules are valid when nested; a nested
  `@layer` *statement* is dropped: `.a { @layer theme, base; } @layer base, theme; .a { @layer theme { & { color: green } } } @layer base { .a { color: red } }`
  → green (order base, theme). Counting the nested statement makes theme first and picks red.
  [WPT css-nesting/nesting-layer.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-nesting/nesting-layer.html) [C155]
  The statement is dropped inside a group rule nested in the style rule too, `.a { @container (width > 0) { @layer y, x; } }`
  or `.a { @layer z { @layer y, x; } }`, but a nested `@scope` starts a context of its own, where the statement
  counts: `.a { @scope (.b) { @layer y, x; } } @layer x { p { color: green } } @layer y { p { color: red } }` → green
  (**NE-layer-statement-in-nested-scope**). [C155]
- **NE-emptied-layer-in-rule** A `@layer` block nested in a style rule places its layer whether or not anything in it
  survives, and a pruner that writes an emptied one back as a statement writes something invalid there:
  `.a { @layer x { .absent { color: red } } } @layer y { .one { color: green } } @layer x { p { color: red } }` on
  `<div class=a><p id=t class=one><p>` → green (x before y); saved as `.a { @layer x; }`, x moves after y and the
  red kept for the second `<p>` wins on `#t`. [C155]
- **NE-at-nest** `@nest` was removed from the spec; it is an unknown at-rule now:
  `p { color: green; @nest & { color: red } }` → green. [C155]
- **NE-empty-rule-splits-decls** A nested rule, even an empty one, ends a run of declarations:
  `p { color: red } #t { color: green; .x {} color: red; color: revert-rule }` → green, since the run after
  `.x {}` is a nested declarations rule of its own, which `revert-rule` reverts alone. Removing `.x {}`, as
  empty or as emptied by the pruning, merges the runs and picks red. An invalid rule (`@layer x;`, `!!{}`)
  splits nothing. [WPT css-nesting/nesting-revert-rule.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-nesting/nesting-revert-rule.html) [C155]
- Nested `@scope` inside a style rule: SC-nested-in-rule. Nested `@starting-style`: AT-starting-style.

## 6. Cascade layers

[C5 §6.4](https://drafts.csswg.org/css-cascade-5/#layering). Order is by *first declaration* of each
name, nested layers sort inside their parent, the implicit (unlayered) sub-layer of each parent comes
last, and anonymous layers are unique per occurrence.

- **LY-unlayered-wins** `@layer a { #t { color: red } } p { color: green }` → green. [C155]
- **LY-first-mention** `@layer b, a; @layer a { p { color: green } } @layer b { p.c { color: red } }` → green. [C155]
- **LY-important-inverted** `@layer a { p { color: green !important } } @layer b { #t { color: red !important } } #t { color: red !important }`
  → green: for `!important`, the first layer wins and unlayered is weakest. [WPT css-cascade/layer-important.html] [C155]
- **LY-important-vs-inline** `@layer a { p { color: green !important } }` + `style="color: red"` → green;
  `@layer a { p { color: red !important } }` + `style="color: green !important"` → green (element-attached
  important beats important rules in every layer). [WPT css-cascade/layer-vs-inline-style.html] [C155]
- **LY-anon-distinct** `@layer { p.c { color: red } } @layer { p { color: green } }` → green: two anonymous
  layers, the later wins regardless of specificity. Treating "anonymous" as one layer picks red. [C5 §6.4.2.1](https://drafts.csswg.org/css-cascade-5/#unnamed-layers) [C155]
- **LY-import-anon** `@import url("data:text/css,p.c{color:red}") layer; @import url("data:text/css,p{color:green}") layer;`
  → green (two distinct anonymous layers). [C155]
- **LY-nested-name** `@layer a { @layer b { p.c { color: red } } } @layer b { p { color: green } }` → green:
  `a.b` and top-level `b` are different layers (order a.b, a, b). [C155]
- **LY-dotted-same** `@layer a.b { p { color: red } } @layer a { @layer b { p { color: green } } }` → green:
  `a.b` is the same layer as `a { b }`; equal specificity, later wins. [C155]
- **LY-implicit-sublayer** `@layer a { p { color: green } @layer x { p.c { color: red } } }` → green: `a`'s
  own rules sit in an implicit sub-layer after `a.x`. [C5 §6.4.3](https://drafts.csswg.org/css-cascade-5/#layer-ordering) [C155]
- **LY-false-media-no-order** `@media not all { @layer b { } } @layer a { p { color: red } } @layer b { p { color: green } }`
  → green: a layer first mentioned under a false global condition does not take that position. Same with
  `@supports (bogus: 1) { @layer b {} }` and `@media print { @layer b; }`. [C5 §6.4.3] [C155]
- **LY-viewport-media-order** `@media (min-width: 600px) { @layer b { } } @layer a { p { color: green } } @layer b { p { color: red } }`
  → green at 800 px wide, red below 600 px. Capture at one width and replay at another: the pruner must not
  settle layer order from capture-time media results. [C5 example] [C155 at 800 px]
- **LY-container-always-counts** `@container (width > 99999px) { @layer b { } } @layer a { p { color: green } } @layer b { p { color: red } }`
  → green: element-dependent conditions (container queries) always contribute to layer order, so `b`
  comes first even though the query is false ([csswg#6407](https://github.com/w3c/csswg-drafts/issues/6407)).
  Also with the statement form `@container (…) { @layer b; }`. [C155]
- **LY-scope-and-starting-style-count** `@scope (.nomatch) { @layer b { } }` and `@starting-style { @layer b { } }`
  before `@layer a {…green} @layer b {…red}` → green: neither is a condition, so `b` is declared first.
  ([C6 §3.5.5](https://drafts.csswg.org/css-cascade-6/#scope-scope), [css-transitions-2 §3.3](https://drafts.csswg.org/css-transitions-2/#defining-before-change-style)) [C155]
- **LY-failed-import-keeps-layer** `@import url(missing-404.css) layer(a); @layer b { p { color: green } } @layer a { p { color: red } }`
  → green: "The layer is added to the layer order even if the import fails". Dropping a failed `@import`
  at capture reorders layers to b, a → red. [C5 §2](https://drafts.csswg.org/css-cascade-5/#at-import) [C155]
- **LY-import-conditions-gate-layer** `@import url("data:text/css,") layer(b) print; @layer a { p { color: red } } @layer b { p { color: green } }`
  → green (import condition false → `b` not declared there). Same with `supports(bogus: 1)`. [C5 §2] [C155]
- **LY-import-inline-wrapping** Inlining `@import url(x) layer(b) print` as `@layer b { @media print { … } }`
  declares `b` unconditionally: `@layer b { @media print { } } @layer a { p { color: red } } @layer b { p { color: green } }`
  → **red**. The correct wrapping is `@media print { @layer b { … } }`. [C155]
- **LY-statement-before-import** `@layer b; @import url("data:text/css,p{color:green}") layer(a); @layer b { p { color: red } }`
  → green (order b, a). [C155]
- **LY-import-after-block** `@layer a { p { color: green } } @import url("data:text/css,p{color:red}");` →
  green: only `@layer` *statements* may precede `@import`; after a block the `@import` is ignored. Hoisting it
  when inlining revives it. [C5 §6.4.4.2](https://drafts.csswg.org/css-cascade-5/#layer-empty) [C155]
- **LY-cross-sheet** `<style>@layer b, a;</style><style>@layer a { p { color: green } } @layer b { p.c { color: red } }</style>`
  → green: layer order is document-wide (per origin and tree). Per-stylesheet ordering, or dropping the
  first `<style>` because it "has no rules", picks red. [C155]
- **LY-keyword-name** The spec makes CSS-wide keywords invalid layer names ([C5 §6.4.2](https://drafts.csswg.org/css-cascade-5/#layer-names)),
  but Chrome 155 accepts them: `p { color: green } @layer initial { p { color: red !important } }` → **red**
  (the layer block applies; same for `inherit`, `unset`, `revert`, `revert-layer`, `revert-rule`, `a.initial`).
  The WG treats this as a browser bug ([csswg#10067](https://github.com/w3c/csswg-drafts/issues/10067)); a
  spec-faithful pruner drops a rule Chrome uses. (Without `!important` the case cannot tell: unlayered
  `p { color: green }` wins either way.) [C155]
- **LY-keyframes-by-layer** Name-defining at-rules resolve collisions by layer order
  ([csswg#6404](https://github.com/w3c/csswg-drafts/issues/6404)):
  `@layer framework, override; @layer override { @keyframes k { from, to { color: green } } } @layer framework { @keyframes k { from, to { color: red } } } p { animation: k 10s paused }`
  → green although the red `@keyframes` is last. Same for `@property` (`@layer a, b; @layer b { @property --c {…green} } @layer a { @property --c {…red} }`
  → green), `@font-face`, `@counter-style` ([WPT layer-*-override.html](https://github.com/web-platform-tests/wpt/tree/master/css/css-cascade)).
  Unlayered duplicates: last wins (`@keyframes k {red} @keyframes k {green}` → green); the same holds for
  `@position-try` and `@function` (Chrome 139+), and a whole block wins, without merging. [C155]
- **LY-empty-block-kills-import** Only `@layer` *statements* may precede `@import` ([csswg#6522](https://github.com/w3c/csswg-drafts/issues/6522)):
  `@layer a { } @import url("data:text/css,p{color:green}"); p { color: red }` → **red** (the import is
  invalid), while `@layer a; @import url(…green…);` → green. A pruner that empties a layer block before an
  `@import` must not turn a statement into a block, nor the reverse. [C155]

## 7. revert, revert-layer, revert-rule and the other CSS-wide keywords

A declaration whose value is a cascade-dependent keyword is "the winner" only nominally: the browser
then uses whatever wins *without* it, so the pruner must keep that next declaration too.
[C5 §7.3](https://drafts.csswg.org/css-cascade-5/#defaulting-keywords).

- **RV-revert-layer-prev** `@layer a { p { color: green } } @layer b { p { color: red } p { color: revert-layer } }`
  → green. Deleting `a`'s rule as "beaten by the last declaration" gives black. [C155]
- **RV-revert-layer-from-unlayered** `@layer a { p { color: green } } p { color: red; color: revert-layer }` → green. [C155]
- **RV-revert-layer-important** An `!important` `revert-layer` skips its own layer *and everything between
  its normal and important levels*, i.e. all normal declarations of later layers and unlayered ones:
  `@layer z, a, b; @layer z { p { color: green } } @layer a { p { color: revert-layer !important } } @layer b { p { color: red } } p { color: red }`
  → green. "Fall back to the next-lower declaration" picks red. [C5 §7.3.5](https://drafts.csswg.org/css-cascade-5/#revert-layer)
  ("or between its normal and important levels in the cascade") [C155]; also
  [WPT revert-layer-005.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-cascade/revert-layer-005.html).
- **RV-inline-revert-layer** `p { color: green }` + `style="color: red; color: revert-layer"` → green. [WPT revert-layer-009] [C155]
- **RV-inline-important-revert-layer** `p { color: green }` + `style="color: red; color: blue !important; color: revert-layer !important"`
  → green: important `revert-layer` in a style attribute reverts all element-attached styles (normal too)
  and animations, but not important author rules: with `p { color: green !important } p { color: red }` +
  `style="color: revert-layer !important"` → green from the important rule ([csswg#6743](https://github.com/w3c/csswg-drafts/issues/6743), WPT revert-layer-012). [C155]
- **RV-all-revert-layer** `@layer a { p { color: green } } p { color: red; all: revert-layer }` → green. [C155]
- **RV-revert-skips-all-author** `body { color: blue } @layer a { p { color: red } } p { color: revert }` →
  blue (inherited): `revert` drops the whole author origin, including layers. `revert !important` likewise
  ignores `#t { color: red }`. [C5 §7.3.4](https://drafts.csswg.org/css-cascade-5/#default) [C155]
- **RV-revert-not-noop** `revert` is not "as if absent": with presentational hints it reverts them too.
  `<img width=44 height=33 src=(60×60 svg)>` + `img { width: revert; height: revert }` → 60px (natural size),
  whereas removing the declarations gives 44px. With only `width: revert` the width becomes 33px (height hint
  plus aspect ratio). [C5 §6.5](https://drafts.csswg.org/css-cascade-5/#preshint), [WPT presentational-hints-rollback.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-cascade/presentational-hints-rollback.html) [C155]
- **RV-revert-layer-to-hint** `img { width: revert-layer }` on the same image → 44px: for `revert-layer` the
  presentational-hint origin is a separate origin, so it rolls back onto the attribute. [C155]
- **RV-logical-pair** `@layer one { div { height: 100px } } @layer two { div { height: 200px } div { block-size: revert-layer } }`
  → height 100px: reverting one member of a logical pair reverts both ([C5 §7.3.5 example]). A pruner keyed
  by property name sees `height: 200px` (layer two) beat `height: 100px` (layer one) and deletes the
  latter, which is the value the browser uses. [C155]
- **RV-revert-rule** (cascade-5, [csswg#10443](https://github.com/w3c/csswg-drafts/issues/10443); supported by
  Chrome 155): `p { color: green } p { color: red; color: revert-rule }` → green (the whole current rule is
  ignored, not only the earlier declaration in it). Inside layers it reverts only to the previous rule:
  `@layer a { p { color: green } } @layer b { p { color: red } p { color: revert-rule } }` → **red**. Treating
  `revert-rule` like `revert-layer` picks green. [C5 §7.3.6](https://drafts.csswg.org/css-cascade-5/#revert-rule-keyword) [C155]
- **RV-display-initial** `div { display: initial }` → `inline`, not `block`: `initial` is the property's
  initial value, not the UA style. Dropping it as "default" changes layout. `div { display: inline } div { display: revert }`
  → `block`. [C155]
- **RV-unset** `body { color: green } p { color: red } p { color: unset }` → green (inherits). [C155]
- **RV-all-revert-ua** `a { color: red } a { all: revert }` on a link → UA link color `rgb(0, 0, 238)`. [C155]
- **RV-inherit-noninherited** `div { border: 3px solid green } p { border: 1px solid red } p { border: inherit }`
  → `border-top-width` 3px. [C155]
- **RV-all-skips** `all` does not reset `direction`, `unicode-bidi` or custom properties:
  `p { direction: rtl; --x: green } p { all: initial }` → direction `rtl`, `--x` green; so `all` never makes an
  earlier `direction` or `--x` declaration lose. [C5 §3.2](https://drafts.csswg.org/css-cascade-5/#all-shorthand) [C155]

## 8. @scope

[C6 §3.5](https://drafts.csswg.org/css-cascade-6/#scoped-styles). Scoped selectors are relative to an
implied `:scope` that adds no specificity; the prelude adds none either
([csswg#8500](https://github.com/w3c/csswg-drafts/issues/8500), [#10196](https://github.com/w3c/csswg-drafts/issues/10196));
`:scope` written out is (0,1,0); `&` behaves like `:where(:scope)` = 0
([csswg#9740](https://github.com/w3c/csswg-drafts/issues/9740), [WPT css-cascade/scope-specificity.html](https://github.com/web-platform-tests/wpt/blob/master/css/css-cascade/scope-specificity.html)).
Proximity is compared after specificity and before order; unscoped rules have infinite proximity.

- **SC-proximity-beats-order** `@scope (.b) { span { color: green } } @scope (.a) { span { color: red } }`
  on `.a > .b > span#t` → green. [WPT scope-proximity.html] [C155]
- **SC-specificity-beats-proximity** `@scope (.a) { span[id] { color: green } } @scope (.b) { span { color: red } }`
  → green. [WPT scope-proximity.html] [C155]
- **SC-scoped-beats-unscoped** `@scope (.a) { span { color: green } } span { color: red }` → green
  (same specificity; any finite proximity beats unscoped). [C155]
- **SC-prelude-adds-nothing** `@scope (#r) { span { color: red } } #r span { color: green }` → green:
  `#r span` (1,0,1) > scoped `span` (0,0,1). Giving the scoped rule the prelude's specificity (nesting-style)
  makes it a tie that proximity resolves to red. [C6 §3.5.1 note] [C155]
- **SC-amp-zero** `@scope (#r) { & span { color: red } } @scope (#r) { span { color: green } }` → green:
  `& span` = (0,0,1) like `:where(:scope) span`; nesting semantics (`&` = `:is(#r)`) picks red. [C155]
- **SC-scope-pc** `@scope (#r) { :scope span { color: green } } @scope (#r) { span { color: red } }` → green
  ((0,1,1) vs (0,0,1)). [C155]
- **SC-root-not-self** `p { color: green } @scope (.a) { .a { color: red } }` on `<p id=t class=a>` → green:
  scoped selectors are `:scope .a`, so the root does not match itself without `:scope`/`&`.
  `@scope (.a) { :scope { color: green } }` does match it. [WPT scope-evaluation.html] [C155]
- **SC-limit-excluded** `@scope (.a) to (.b) { … }`: the limit element and its descendants are out of scope:
  `span { color: green } @scope (.a) to (.b) { span { color: red } }` on `.a > .b > span#t` → green; the
  `.b` element itself too. `to (.b > *)` makes `.b` in scope and its children out. [C155]
- **SC-amp-out-of-scope** Only the subject of a scoped rule has to be in scope, so `&` in a nested rule may stand for
  an element out of scope: a limit element, `@scope (.b) to (.c) { :scope .c { & + .a { color: green } } } .a { color: red }`
  on `.b > .c + .a#t` → green, or one outside the root, `@scope (.b) { .p:has(> :scope) { & .x { color: green } } } .x { color: red }`
  on `.p > .b > .x#t` → green, although the parent matches nothing in scope either way. A pruner that drops the
  parent as unmatched loses the nested rule. [C155]
- **SC-to-scope-empty** `<scope-end>` selectors are relative to the root like scoped rules, so `to (.a)` means
  `:scope .a` and never matches the root itself (`@scope (.a) to (.a) { span { color: green } } span { color: red }`
  → green), but `to (:scope)` does match the root and empties the scope: `@scope (.a) to (:scope) { … }`
  matches nothing, not even the root ([WPT scope-evaluation.html "Scope with no elements"](https://github.com/web-platform-tests/wpt/blob/master/css/css-cascade/scope-evaluation.html)),
  although the spec prose says limits are *descendants* of the root. [C155]
- **SC-any-limit** With `to (.b, .c)` an element under either limit is out of scope. [WPT] [spec]
- **SC-sibling-never** `p { color: green } @scope (.a) { :scope + p { color: red } }` → green: the subject
  must be inside the scope; `:scope > :scope` never matches either. [WPT scope-evaluation.html] [C155]
- **SC-relative-child** `@scope (.a) { > span { color: green } } span { color: red }` → only direct children
  of the root are green. [C155]
- **SC-implicit-root** `<div><style>@scope { p { color: green } }</style><p id=t></div><p id=u>` → `#t`
  green, `#u` unstyled: the root is the parent of the owner node. Moving `<style>` elements (for example into
  `<head>`) or merging sheets changes the root: the same `@scope { p { color: red } }` in a `<head>` style
  matches nothing in `<body>`. In a shadow root, a prelude-less `@scope` at the top level is rooted at the
  host ([csswg#9178](https://github.com/w3c/csswg-drafts/issues/9178); `@scope { :scope { color: green } }` styles the host). [C155]
- **SC-nested-innermost** Proximity is measured from the innermost `@scope` root:
  `@scope (.outer) { @scope (.mid) { span { color: green } } } @scope (.inner) { span { color: red } }` on
  `.outer > .inner > .mid > span#t` → green (1 hop from `.mid` vs 2 from `.inner`). [C6 §3.5.5](https://drafts.csswg.org/css-cascade-6/#scope-scope),
  [csswg#10795](https://github.com/w3c/csswg-drafts/issues/10795) (open) [C155]
- **SC-match-via-farther-root** An element under two roots of the same rule gets the proximity of the root
  through which the selector actually matches: `@scope (.foo) { span.q { color: green } } @scope (.foo) { .bar span { color: red } }`
  on `.foo > .foo.bar > span#t.q` → green. `.bar span` only matches via the outer root (the inner root is
  `.bar` itself and is not its own descendant), so it is 2 hops; `span.q` is 1 hop. "Nearest root containing
  the element" gives both 1 hop and picks red by order. [WPT scope-proximity.html "Identical root with further proximity"] [C155]
- **SC-decls-zero** Bare declarations in `@scope` are `:where(:scope) { … }`: `@scope (#t) { color: red } p { color: green }`
  → green. [C6 §3.5.6](https://drafts.csswg.org/css-cascade-6/#scoped-declarations), [csswg#10389](https://github.com/w3c/csswg-drafts/issues/10389) [C155]
- **SC-important-proximity** `!important` does not invert proximity: `@scope (.a) { span { color: red !important } } @scope (.b) { span { color: green !important } }`
  on `.a > .b > span` → green (closer root). [C155]
- **SC-layer-before-proximity** Layers outrank proximity: `@layer a { @scope (.r) { span { color: red } } } span { color: green }`
  → green; `@layer l { @scope (.b) { span { color: red } } } @scope (.a) { span { color: green } }` → green
  (unlayered, farther root). [C155]
- **SC-layer-in-scope** `@scope (.r) { @layer a { span { color: green } } } @layer a { span { color: red } }`
  → green: a layer inside `@scope` is the global layer `a`; same layer, equal specificity, and the scoped
  rule wins on proximity although it comes first. [C155]
- **SC-inline-beats-scoped** `@scope (.a) { span { color: red } }` + `style="color: green"` → green. [C155]
- **SC-has-root** `span { color: green } @scope (.a:has(.c)) { span { color: red } }` on `.a > span#t`
  (no `.c`) → green. Root selectors are full selectors (`:has()`, `:hover`, …). [C155]
- **SC-state-root** `@scope (.a:hover) { span { color: red } } span { color: green }` → green while not
  hovered; a pruner must not delete `span { color: green }` because the scoped rule wins when hovered, nor
  delete the scoped rule because it does not match at capture. [WPT scope-hover.html, scope-focus.html] [C155 static half]
- **SC-nested-in-rule** `.a { @scope (.b) { span { color: green } } } span { color: red }` on
  `.a > .b > span#t` → green; the same markup without `.a` above `.b` → the scoped rule does not apply
  (the prelude is relative to `&`). [WPT scope-nesting.html] [C155] In two cases Chrome 155 ignores the
  rule and applies the scoped rules whatever it matches: without a prelude, `.none { @scope { p { … } } }`
  is rooted at the stylesheet's parent element; inside another `@scope`, the prelude is relative to that
  scope's root, so `@scope (.x) { .none { @scope (.b) { … } } }` roots at every `.b` in `.x`, and
  `(:scope .b)` there matches nothing. [C155]
- **SC-import-scope-unsupported** `@import url(x.css) scope((.s))` (and the bare `scope` keyword) is in the
  cascade-6 draft ([csswg#7348](https://github.com/w3c/csswg-drafts/issues/7348)) but Chrome 155 ignores the
  whole `@import`: `@import url("data:text/css,.x{color:green}") scope((.s)); .x { color: red }` → red
  everywhere. An inliner that turns it into `@scope (.s) { … }` changes the page. [C155]

## 9. Importance, origins, element-attached styles, animations, presentational hints

- **IM-bang-variants** `!important` is `!` + optional whitespace/comments + `important`, case-insensitive:
  `#t { color: red } p { color: green ! IMPORTANT }` → green; `p { color: green !/**/important }` → green.
  A regex for `!important` misses both. `color: red !important !important` and `color: red !ie` are invalid
  declarations (an earlier green survives). [css-syntax-3 "consume a declaration"](https://drafts.csswg.org/css-syntax-3/#consume-declaration) [C155]
- **IM-anim-beats-inline** `@keyframes k { from, to { color: green } } p { animation: k 10s paused }` +
  `style="color: red"` → green: the animation origin outranks all normal declarations, inline included. [C155]
- **IM-important-beats-anim** `… p { animation: k 10s paused } p { color: green !important }` with `k` red → green. [C155]
- **IM-keyframe-important-ignored** `!important` inside a keyframe makes that declaration invalid:
  `@keyframes k { from, to { color: green; color: red !important } }` → green. Deduplicating keyframe
  declarations by "last wins" keeps the invalid one. [css-animations-1](https://drafts.csswg.org/css-animations-1/#keyframes) [C155]
- **IM-transitions-top** Transition declarations outrank even `!important` author ones while running
  ([C5 §6.1](https://drafts.csswg.org/css-cascade-5/#cascade-sort), [WPT important-transition-manual.html]). Capture
  mid-transition sees transient values. [spec]
- **IM-preshint-below-author** Presentational hints (`width=`, `bgcolor=`, `<font color>`, `align=`, …) are an
  origin below every author declaration, layered or not: `<img width=200>` + `@layer { img { width: 100px } }`
  → 100px; `style="width: 100px"` likewise. A pruner must never let a hint "beat" an author rule.
  [C5 §6.5](https://drafts.csswg.org/css-cascade-5/#preshint), [WPT presentational-hints-cascade.html], [HTML §15.3](https://html.spec.whatwg.org/multipage/rendering.html#presentational-hints) [C155]
- **IM-preshint-uncovered** The reverse trap: `font { color: inherit } body { color: green }` on
  `<font id=t color=red>` → green. Dropping `color: inherit` as a no-op on an inherited property uncovers the
  hint (red). Same for `td { background-color: transparent }` over `<td bgcolor=red>` (verified: transparent),
  `img { width: auto }` over `width=`. [C155]
- **IM-ua-important** UA `!important` beats author `!important`: `input { display: block !important }` on
  `<input type=hidden>` → `none` (Chrome UA: `input[type="hidden" i] { display: none !important }`). [C155]
- **IM-style-attr-dup** `style="color: green; color: bogus"` → green; style attributes follow the same
  last-valid-wins rule as rules. [C155]
- **IM-position-try-origin** `@position-try` declarations live in the position-fallback origin, above
  normal author declarations: an anchored box whose base `top: 99999px` overflows takes `top: 7px` from
  `@position-try --f` once that fallback is chosen, beating the author rule. The `@position-try` rule has
  no selector; a pruner must keep it. `!important` inside it, or a property it does not accept (`color`),
  is dropped; `margin-left: 1px !important` on the element beats the fallback's `margin-left`
  ([csswg#9149](https://github.com/w3c/csswg-drafts/issues/9149)).
  [anchor-position §6.4](https://drafts.csswg.org/css-anchor-position-1/#position-fallback-origin) [C155]
- **IM-top-layer-computed** Not a cascade winner but a computed-value override: `dialog { position: static }`
  on a `showModal()` dialog computes to `absolute` (top-layer elements force `absolute`/`fixed`). The saved
  page cannot reproduce modal state at all (ST-modal). [css-position-4 top layer](https://drafts.csswg.org/css-position-4/#top-styling) [C155]
- **IM-extension-user-css** Styles injected by extensions with `chrome.scripting.insertCSS({origin: "USER"})`
  are in the user origin and invisible to `document.styleSheets`; they affect capture-time computed styles
  only ([chrome.scripting StyleOrigin](https://developer.chrome.com/docs/extensions/reference/api/scripting#type-StyleOrigin)). [spec]

## 10. Declarations: validity, names, custom properties

Invalid declarations are dropped at parse time and never compete ([css-syntax-3](https://drafts.csswg.org/css-syntax-3/#consume-declaration),
[css-values-4 §2.1](https://drafts.csswg.org/css-values-4/#about-invalid)). Declarations containing
`var()` are valid at parse time whatever they expand to, and if the expansion is invalid the property
becomes *invalid at computed-value time* (behaves as `unset`), it does **not** fall back to an earlier
declaration ([css-values-5](https://drafts.csswg.org/css-values-5/#invalid-at-computed-value-time)).
A pruner that validates values itself must agree with the browser in both directions.

- **DV-invalid-later** `p { color: green; color: bogus }` → green; also `color: frobnicate(1)` (unknown
  function) and `width: -moz-available` (unknown vendor value) never override. [C155]
- **DV-vendor-value-valid** `div { width: 100px } div { width: -webkit-fill-available }` → the later wins in
  Chrome (300px in a 300px parent). A validator that rejects `-webkit-*` values keeps 100px and may delete
  the real winner. [C155]
- **DV-iacvt-unset** `body { color: blue } p { --len: 10px } p { color: green } p { color: var(--len) }` →
  blue (inherited). Treating the `var()` declaration as invalid and keeping green as winner is wrong; deleting
  `color: green` is right. [C155]
- **DV-var-fallback** `p { color: red } p { color: var(--undefined, green) }` → green; `--x: initial` makes `--x`
  the guaranteed-invalid value so `var(--x, green)` → green even when an ancestor sets `--x: red`. [VARS §2](https://drafts.csswg.org/css-variables-1/#guaranteed-invalid) [C155]
- **DV-custom-important** `p { --c: green !important } p.c { --c: red } p { color: var(--c) }` → green:
  custom properties cascade with importance like any other property. [C155]
- **DV-custom-case** `p { --Foo: green; --foo: red; color: var(--Foo) }` → green: custom property names are
  case-sensitive. Lower-casing property names to key the cascade merges them and deletes `--Foo`. [C155]
- **DV-name-case** `p { color: red } p { COLOR: green }` → green: standard property names are ASCII
  case-insensitive. Keying the cascade on raw names keeps both (safe but blind); lower-casing is right for
  standard properties and wrong for custom ones (DV-custom-case). [C155]
- **DV-name-escape** `p { color: red } p { col\6f r: green }` → green (escaped property name is `color`). [C155]
- **DV-value-case** `p { color: red } p { color: GREEN }` → green. [C155]
- **DV-hacks** `color: red\9` (IE hack: ident `red<TAB>`), `*color: red`, `_color: red`, `colour: red`
  (unknown property) are all invalid and do not override an earlier green. [C155]
- **DV-registered-iacvt** `@property --c { syntax: '<color>'; inherits: false; initial-value: green } p { --c: red } p { --c: 10px } p { color: var(--c) }`
  → green: the cascade picks `10px` (custom properties accept anything at parse time), which is invalid for
  the registered syntax at computed-value time, so `--c` becomes its initial value. Deleting the `@property`
  rule (it "matches nothing") changes the result to black/unset. [css-properties-values-api-1 §2.2](https://drafts.css-houdini.org/css-properties-values-api-1/#parsing-custom-properties) [C155]
- **DV-registered-noninherit** `@property --c { syntax: '<color>'; inherits: false; initial-value: green } div { --c: red } p { color: var(--c) }`
  on `<div><p id=t>` → green: registration turns off inheritance. [C155]
- **DV-property-last-wins** Two unlayered `@property --c` rules: the last one wins (initial-value green
  from the second) → green; with layers, layer order decides (LY-keyframes-by-layer). [C155]
- **DV-keyframes-names** `@keyframes K {red} @keyframes k {green} p { animation: k … }` → green: keyframes names
  are case-sensitive `<custom-ident>`s; two `@keyframes k` → last wins. [C155]

## 11. Shorthands, aliases and logical property groups

A shorthand sets all of its longhands, including reset-only ones, and `!important` on a shorthand applies
to all of them ([C5 §3](https://drafts.csswg.org/css-cascade-5/#shorthand)). Legacy *name* aliases are the
same property at parse time; legacy *shorthands* are shorthands ([C5 §3.1](https://drafts.csswg.org/css-cascade-5/#aliasing)).
Logical and physical longhands of one *logical property group* cascade together, in declaration order,
mapped through the element's own writing mode and direction ([LOGICAL §4](https://drafts.csswg.org/css-logical-1/#logical-property-group)).
A pruner that keys the cascade by exact property name is safe as long as it never deletes across names;
one that expands shorthands or maps logical properties must get every case below right.

- **SL-reset-only** `p { font-kerning: none } p { font: 16px serif } p.c { font-style: normal; font-variant: normal; font-weight: normal; font-stretch: normal; font-size: 16px; line-height: normal; font-family: serif }`
  → `font-kerning: auto`: every settable longhand of `font` is overridden by `p.c`, but `font` also resets
  `font-kerning`, `font-size-adjust`, `font-variant-*`, `font-feature-settings`, `font-optical-sizing`, …
  Deleting the "fully overridden" shorthand lets `none` through. [C155]
- **SL-border-image** `p { border-image: linear-gradient(red, red) 1 } p { border: 2px solid green }` →
  `border-image-source: none` (`border` resets `border-image`). [C5 §3] [C155]
- **SL-font-line-height** `p { line-height: 3 } p { font: 16px serif }` → `normal`. [C155]
- **SL-background-position-x** `p { background-position-x: 10px } p { background: green }` → `0%`. [C155]
- **SL-overflow** `p { overflow-x: hidden } p { overflow: visible }` → `visible`. [C155]
- **SL-important-shorthand** `p { margin: 0 !important } p#t { margin-left: 5px }` → `0px`. [C155]
- **SL-white-space** `white-space` is now a shorthand of `white-space-collapse`, `text-wrap-mode` (and
  `white-space-trim`): `p { text-wrap-mode: nowrap } p { white-space: normal }` → `text-wrap-mode: wrap`;
  `p { white-space: pre } p { white-space-collapse: collapse }` → `white-space` serializes as `nowrap`.
  A model that still treats `white-space` as a longhand misses both. [css-text-4 §3](https://drafts.csswg.org/css-text-4/#white-space-property) [C155]
- **SL-text-wrap** `text-wrap` is a shorthand of `text-wrap-mode` + `text-wrap-style`:
  `p { text-wrap-style: balance } p { text-wrap: nowrap }` → `text-wrap-style: auto`. [C155]
- **SL-animation-reset-only** `p { animation-timeline: scroll() } p { animation: none }` →
  `animation-timeline: auto` (reset-only sub-property). Same trap for `animation-range-*`. [C155]
- **SL-reset-table** `p { <earlier> } p { <later> }`, then read one longhand. "Reset" means the later
  shorthand overrides the earlier longhand, so deleting the shorthand as "fully overridden" or keeping the
  longhand as "unrelated" both go wrong somewhere. [C155]

  | earlier | later | read | Chrome 155 |
  |---|---|---|---|
  | `align-items: end` | `place-items: center` | `align-items` | `center` (reset) |
  | `grid-row-start: 3` | `grid-area: auto` | `grid-row-start` | `auto` (reset) |
  | `transition-duration: 5s` | `transition: color` | `transition-duration` | `0s` (reset) |
  | `text-decoration-color: red` | `text-decoration: underline` | `text-decoration-color` | `currentcolor` (reset) |
  | `left: 5px` | `inset-inline: 2px` | `left` | `2px` (LTR) |
  | `inset-inline-start: 5px` | `inset: 1px` | `left` | `1px` |
  | `border-top-width: 9px` | `border-block-start: 1px solid` | `border-top-width` | `1px` |
  | `border-image-width: 5px` | `border-top: 1px solid` | `border-image-width` | `5px` (not reset; `border` would) |
  | `scroll-margin-top: 9px` | `scroll-margin: 1px` | `scroll-margin-top` | `1px` |
  | `contain-intrinsic-width: 9px` | `contain-intrinsic-size: 1px` | `contain-intrinsic-width` | `1px` |
  | `column-count: 3` | `columns: 10em` | `column-count` | `auto` (reset) |
  | `flex-basis: 50px` | `flex: 1` | `flex-basis` | `0%` (reset) |
  | `row-gap: 9px` | `gap: 1px 2px` | `row-gap` | `1px` |
  | `mask-image: linear-gradient(…)` | `mask: none` or `-webkit-mask: none` | `mask-image` | `none` (reset) |
  | `animation-name: foo` | `animation: 1s` | `animation-name` | `none` (reset) |
  | `outline-offset: 9px` | `outline: 1px solid` | `outline-offset` | `9px` (not a sub-property) |
  | `list-style-image: linear-gradient(…)` | `list-style: square` | `list-style-image` | `none` (reset) |
  | `text-emphasis-color: red` | `text-emphasis: dot` | `text-emphasis-color` | `currentcolor` (reset) |
  | `container-type: inline-size` | `container: foo` | `container-type` | `normal` (reset) |
  | `font-synthesis-weight: none` | `font-synthesis: style` | `font-synthesis-weight` | `none` (keyword list: unlisted = none) |
  | `font-variant-emoji: emoji` | `font: 16px serif` | `font-variant-emoji` | `normal` (reset) |
  | `background-clip: content-box` | `background: red` | `background-clip` | `border-box` (reset) |
  | `text-wrap-style: balance` | `white-space: nowrap` | `text-wrap-style` | `balance` (not reset) |
  | `corner-shape: bevel` | `border-radius: 5px` | `corner-shape` | `superellipse(0)` = bevel (not reset) |
  | `text-box-trim: trim-both` | `text-box: normal` | `text-box-trim` | `none` (reset) |
  | `position-try-order: most-width` | `position-try: none` | `position-try-order` | `normal` (reset) |
  | `zoom: 2` | `all: initial` | `zoom` | `1` (`all` resets `zoom`) |

  Also reported by the research agent for Chrome 155: `font` resets kerning, feature/variation settings,
  optical sizing, size-adjust, language-override, stretch and line-height but not `font-synthesis-*` or
  `font-palette`; `text-decoration` resets thickness but not `text-underline-offset`; `animation` resets
  `animation-timeline`/`animation-range` even when they come earlier in the same rule, but not
  `animation-composition`; `transition` resets `transition-behavior`; `columns` resets
  `column-height`/`column-wrap`.
- **SL-inset** `p { position: relative; top: 1px } p { inset: 2px }` → `top: 2px`. [C155]
- **SL-gap-alias** `div { display: grid; row-gap: 5px } div { grid-gap: 1px }` → `row-gap: 1px` (`grid-gap` is
  a legacy shorthand of `gap`). [C155]
- **SL-name-alias** `-webkit-transform` is a parse-time alias of `transform`: `p { transform: rotate(45deg); -webkit-transform: none }`
  → `none` (same property, later wins), but `#t { transform: rotate(45deg) } p { -webkit-transform: none }` →
  rotated (specificity). Likewise `word-wrap` → `overflow-wrap` (`p { overflow-wrap: anywhere } p { word-wrap: normal }` → `normal`)
  and `-webkit-mask-image` → `mask-image` in Chrome 155 (`p { mask-image: none } p { -webkit-mask-image: linear-gradient(red, red) }`
  → the gradient). Exact-name keying keeps both (safe); dropping "redundant vendor duplicates" is not. [C155]
- **SL-surrogates** Some `-webkit-` properties are separate properties that share one cascade slot with their
  standard twin (not parse-time aliases): `writing-mode`/`-webkit-writing-mode`, `text-orientation`/`-webkit-text-orientation`,
  `border-image`/`-webkit-border-image`, `box-decoration-break`/`-webkit-box-decoration-break`, the
  `-webkit-transform-origin-*`/`-webkit-perspective-origin-*` longhands. `#t { writing-mode: vertical-rl } p { -webkit-writing-mode: horizontal-tb }`
  → `vertical-rl` (specificity across names); `p { writing-mode: vertical-rl; -webkit-writing-mode: horizontal-tb }`
  → `horizontal-tb` (order across names). [C155]
- **SL-legacy-value-mapping** Legacy shorthands can map values differently: `-webkit-border-radius: 10px 20px`
  gives elliptical corners (`border-top-left-radius: 10px 20px`), unlike `border-radius: 10px 20px`;
  `page-break-after: always` → `break-after: page`. Rewriting one into the other is not neutral. [C155]
- **SL-not-alias** `-webkit-text-fill-color` is not `color`: `p { -webkit-text-fill-color: green; color: red }`
  → text paints green while `color` computes red. Never dedupe them. [C155]
- **SL-logical-order** `p { margin-inline-start: 1px; margin-left: 2px }` → `margin-left: 2px`;
  `q { margin-left: 2px; margin-inline-start: 1px }` → 1px (LTR, horizontal). [LOGICAL §4 example] [C155]
- **SL-logical-rtl** `p { margin-left: 2px } p { margin-inline-start: 1px }` on `<p dir=rtl>` → left 2px,
  right 1px: in RTL `margin-inline-start` pairs with `margin-right`. Assuming LTR deletes `margin-left: 2px`. [C155]
- **SL-logical-specificity** `#t { margin-left: 2px } p { margin-inline-start: 1px }` → 2px: the pair
  cascades together, so specificity applies across the two names. [C155]
- **SL-logical-vertical** `p { writing-mode: vertical-rl; margin-right: 2px } p { margin-block-start: 1px }`
  → `margin-right: 1px` (block-start is the right side in `vertical-rl`). Writing mode is itself cascaded, so
  the mapping must use the element's *computed* writing mode and direction. [C155]
- **SL-computed-fixups** Computed values can differ from every declared value, so "the winner" is not what
  `getComputedStyle` shows: `overflow-x: hidden; overflow-y: visible` → `overflow-y: auto`;
  `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2` → `display: flow-root`;
  `font-family: monospace` → `font-size: 13px` while `monospace, monospace` keeps 16px (so a value minifier
  that dedupes the family list changes font size); top-layer `position` (IM-top-layer-computed). [C155]
- **SL-all-physical-last** `all` sets physical longhands after logical ones, so with `all: inherit` margins
  inherit from their physical counterparts ([LOGICAL §4](https://drafts.csswg.org/css-logical-1/#logical-property-group)). [spec]

## 12. Conditional rules and other at-rules

A pruner must not compare a declaration under a condition with one outside it unless it knows the
condition holds in every context the saved page will be viewed in (viewport size, print, color scheme,
container size, scripting, …).

- **AT-starting-style** `p { color: green } @starting-style { p { color: red } }` → green: `@starting-style`
  rules apply only to the starting style (before the first style change), not the after-change style, so
  they never beat ordinary rules in the computed result; same with nested `p { color: green; @starting-style { color: red } }`
  and with higher specificity `@starting-style { #t { color: red } } p { color: green }`. A pruner that treats
  `@starting-style` as an unconditional block deletes `p { color: green }`. Inside the starting style it
  gets no extra precedence: `@starting-style { p { opacity: 0 } }` placed *before* `p { opacity: 1; transition: … }`
  has no effect, and a nested `@starting-style` at the top of a rule loses to the declarations after it
  ([csswg#11263](https://github.com/w3c/csswg-drafts/issues/11263), open). [css-transitions-2 §3.3](https://drafts.csswg.org/css-transitions-2/#defining-before-change-style) [C155]
- **AT-supports-selector** `p { color: red } @supports selector(:has(a)) { p { color: green } }` → green;
  `@supports selector(:bogus)` → false. [css-conditional-4](https://drafts.csswg.org/css-conditional-4/#at-supports-ext) [C155]
- **AT-supports-unknown** `@supports (color: frob(1))` is false and `not (…)` of it is true;
  `@supports frob(1)` (unknown general-enclosed) is false, and `@supports not frob(1)` is **true** in
  Chrome 155 (verified: `p { color: red } @supports not frob(1) { p { color: green } }` → green). [C155]
- **AT-supports-at-rule** `@supports at-rule(@scope) { … }` is true in Chrome 155. [C155]
- **AT-media-viewport** `p { color: red } @media (min-width: 600px) { p { color: green } }` → green at 800 px;
  deleting `p { color: red }` breaks narrow or print viewing. [C155 at 800 px]
- **AT-media-unknown** An unknown media feature is false, not an error that drops the list:
  `@media (bogus-feature)` → false; `@media (bogus-feature), all` → true; `@media screen and (bogus: 1)` →
  false; `@media not (bogus: 1)` → **false** (unknown → "unknown", and `not unknown` stays unknown → false).
  [mediaqueries-4 "Evaluating media queries"](https://drafts.csswg.org/mediaqueries-4/#evaluating) [C155]
- **AT-media-scripting** `@media (scripting: none) { … }` is false in a normal tab but true when the saved
  page is viewed with scripting disabled (sandboxed iframe without `allow-scripts`, JS off). [C155 for the normal tab]
- **AT-container** `.c { container-type: inline-size; width: 300px } p { color: red } @container (min-width: 200px) { p { color: green } }`
  → green; container queries depend on layout that changes with viewport and fonts. [C155]
- **AT-container-style** A `style()` query compares a custom property's value as written, only the whitespace
  around it trimmed: `.c { --x: a   b } p { color: green } @container style(--x: a b) { p { color: red } }` →
  green, and so with the spaces the other way round or the property in a style attribute; a pruner that
  regenerates the value or the query collapses them. (WPT css-conditional/container-queries/custom-property-style-queries) [C155]
- **AT-media-nested** `p { color: red; @media all { color: green } }` → green. [C155]
- **AT-unknown-at-rule** `p { color: green } @frobnicate { p { color: red } }` → green: unknown at-rules and
  their blocks are dropped, never "unwrapped". [C155]
- **AT-position-try** see IM-position-try-origin. **AT-keyframes/@property** see LY-keyframes-by-layer, DV-*.

## 13. Which stylesheets apply, and in what order

The cascade sees the document's "final CSS style sheets" in tree order of their owner nodes, then
adopted sheets; each `@import` is substituted in place; the same URL linked or imported twice is two
independent sheets ([C5 §2.2](https://drafts.csswg.org/css-cascade-5/#import-processing)). A pruner that
reads sheets from markup text instead of the CSSOM, or rewrites how they are attached, can change both
the set and the order.

- **SS-link-disabled** `<link rel=stylesheet disabled href="data:text/css,p{color:red}">` + `p { color: green }`
  → green. ([SingleFile#1607](https://github.com/gildas-lormeau/SingleFile/issues/1607) was this bug.) [C155]
- **SS-sheet-disabled-by-js** `<style id=s2>p { color: red }</style>` with `s2.sheet.disabled = true` → green
  from an earlier `p { color: green }`. Nothing in the markup says so; serializing the `<style>` revives it. [C155]
- **SS-alternate** `<link rel="alternate stylesheet" title=alt href=…red…>` → not applied. [C155]
- **SS-title-sets** `<style title=a>p { color: green }</style><style title=b>p { color: red }</style>` → green:
  titled sheets form style sheet sets; only the preferred set (the first title seen) applies, so the second
  titled `<style>` is disabled. Untitled sheets always apply. [CSSOM style sheet collections](https://drafts.csswg.org/cssom/#css-style-sheet-collections) [C155]
- **SS-media-attr** `<style media=print>p { color: red }</style>` → not applied on screen, but must be kept. [C155]
- **SS-type-attr** `<style type="text/less">` and even `<style type="text/css; charset=utf-8">` are not CSS:
  the HTML "update a style block" algorithm returns unless `type` is empty or exactly `text/css`
  ([HTML](https://html.spec.whatwg.org/multipage/semantics.html#update-a-style-block)). Both verified: their `p { color: red }` does not apply. [C155]
- **SS-csp** `<meta http-equiv="Content-Security-Policy" content="style-src 'self'">` blocks inline `<style>`
  and `style=""` (and `data:` sheets): everything stays black; `style-src-attr 'none'` blocks only style
  attributes. The saved page usually drops the CSP, reviving all of them; a pruner that reads `<style>` text
  treats blocked sheets as active. [CSP3](https://w3c.github.io/webappsec-csp/#directive-style-src) [C155]
- **SS-svg-style** `<svg><style>p { color: green }</style></svg>` after `<head><style>p { color: red }</style>`
  → green: SVG `<style>` elements are document sheets in tree order. [C155]
- **SS-template-style** `<template><style>p { color: red }</style></template>` → not applied (inert). [C155]
- **SS-noscript-style** `<noscript><style>p { color: red }</style></noscript>` → not applied when scripting
  is enabled (the content is raw text), applied when the saved page is viewed with scripting disabled. [C155 scripting on]
- **SS-body-style-order** `<style>` in `<body>` after `<head>` styles comes later: `p { color: red }` in head,
  `<style>p { color: green }</style>` after the content → green. Hoisting body styles into head is safe only
  if relative order is preserved. [C155]
- **SS-import-position** `@import url("data:text/css,p{color:red}"); p { color: green }` → green: imported
  rules come at the `@import`'s position, before the importer's rules. Appending inlined imports after the
  importer flips it. [C155]
- **SS-repeat-link** `<link href=a.css>` (`p{color:green}`), `<style>p { color: red }</style>`, `<link href=a.css>`
  again → green (the second occurrence is later). Deduplicating to the first occurrence picks red. [C155]
- **SS-repeat-import-layer** `@import a.css; @import b.css; @import a.css;` with `a.css = @layer a { p { color: red } }`,
  `b.css = @layer b { p { color: green } }` → green: layer *order* comes from the first occurrence of `a`.
  Keeping only the last copy of `a.css` gives order b, a → red. So dedupe must keep the first occurrence for
  layer order and the last for unlayered order ([esbuild CHANGELOG](https://github.com/evanw/esbuild/blob/main/CHANGELOG.md), 2023). [C155]
- **SS-insertrule** `s.sheet.insertRule('p { color: green }', 1)` on `<style id=s>p { color: red }</style>` →
  green, while `s.textContent` is still `p { color: red }`; `deleteRule()` diverges the same way, and
  constructed sheets (`new CSSStyleSheet()` + `replaceSync()`) have no text at all. [C155]
- **SS-adopted** document and shadow-root `adoptedStyleSheets` sort after every `<style>`/`<link>` of that tree,
  even ones inserted later (SH-adopted-after). [C155]
- **SS-namespace-per-sheet** `@namespace` applies only to its own sheet, not to importers or imported sheets:
  `@import url("data:text/css,@namespace url(http://www.w3.org/2000/svg); p{color:red}"); p { color: green }`
  → green (the imported `p` means `svg|p`). Inlining that import into the importer either makes the
  `@namespace` invalid (it may not follow other rules: `p { color: green } @namespace url(…svg); p { color: red }`
  → **red**, the namespace rule is ignored) or extends the default namespace to the importer's own selectors. [C155]
- **SS-default-ns-other-sheet** A default namespace in one sheet makes that sheet's type-less compound
  selectors SVG-only: `<style>p { color: green }</style><style>@namespace url(http://www.w3.org/2000/svg); .c { color: red }</style>`
  on `<p id=t class=c>` → green. `querySelectorAll('.c')` ignores `@namespace` and matches the HTML `p`.
  `:is(.c)` alone is still namespace-restricted (the outer compound gets the default namespace); `*|*:is(.c)`
  matches HTML elements. [SEL4 type selectors and namespaces](https://drafts.csswg.org/selectors-4/#type-nmsp), [SEL4 :is()](https://drafts.csswg.org/selectors-4/#matches), [SingleFile#1513](https://github.com/gildas-lormeau/SingleFile/issues/1513) [C155]
- **SS-csstext-loss** Reading rules back from the CSSOM is lossy: `p { margin: var(--m); margin-left: 5px; --m: 7px }`
  serializes as `margin-top: ; margin-right: ; margin-bottom: ; margin-left: 5px; --m: 7px;` (pending-substitution
  longhands have empty values), so re-parsing that text loses `margin-top: 7px`. Any path that rebuilds sheets
  from `cssText` (constructed or `insertRule`d sheets have no other source) must special-case it.
  [csswg#6253](https://github.com/w3c/csswg-drafts/issues/6253) [C155]
- **SS-import-scope** see SC-import-scope-unsupported. **SS-failed-import** see LY-failed-import-keeps-layer.

## 14. Document mode and `CSS.supports()`

- **QM-quirks-class-ci** In quirks mode class and id selectors match ASCII case-insensitively:
  no doctype, `p { color: red } .FOO { color: green }` on `<p class=foo>` → green. If the saved page gains or
  loses a doctype, matching changes. [Quirks](https://quirks.spec.whatwg.org/), [SEL4 class selectors](https://drafts.csswg.org/selectors-4/#class-html) [C155]
- **QM-unitless-length** Quirks mode accepts `width: 200` as `200px` in style sheets:
  `div { width: 100px } div { width: 200 }` → 200px. `@supports (width: 200)` is also true there, but
  `CSS.supports('width', '200')` and `CSS.supports('(width: 200)')` return **false**
  ([css-values-4 App. C](https://drafts.csswg.org/css-values-4/#deprecated-quirky-length)). A pruner that validates
  with `CSS.supports()` and treats "unsupported" as invalid deletes the real winner. [C155]
- **QM-hashless-color** `p { color: red } p { color: 008000 }` in quirks mode → green;
  `CSS.supports('color', '008000')` is false ([css-color-4 App. B](https://drafts.csswg.org/css-color-4/#quirky-color)). [C155]
- **QM-srcdoc** `iframe srcdoc` documents are never in quirks mode: a quirks page saved into, or tested
  through, a `srcdoc` frame changes all three cases above. [HTML iframe srcdoc document](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#an-iframe-srcdoc-document) [C155]

## 15. DOM changes made by the capture

The pruner matches selectors against the live DOM, but the saved page has a different DOM. Any selector
whose match depends on what the capture adds, removes or rewrites can stop or start matching, and any
declaration the pruner deleted because such a rule "won" is then missing. These are `[capture]` cases
unless marked.

- **DM-structural-removed** Removing elements (hidden elements, `<script>`, `<noscript>`, `<template>`,
  `<link rel=preload>`; comment and text nodes never count) shifts `:nth-child()`, `:nth-of-type()`, `:first-child`,
  `:last-child`, `:only-child`, `+`, `~`, `:has()`. E.g. `<ul><li hidden></li><li id=t></li></ul>` with
  `li:nth-child(2) { color: green } li { color: red }`: green live; after removing the hidden `li`, red, and
  if the pruner deleted `li { color: red }` as losing, black. Same with `script + p`, `p:has(+ script)`,
  `body > :last-child`.
- **DM-appended** Elements the capture appends (e.g. an infobar element at the end of `<body>`, an
  archive's `<script>`/`<style>`) break `body > :last-child`, `:nth-last-child()`, `:last-of-type`
  when they share the type, `:only-child`. Verified: appending a `single-file-infobar` element makes
  `body > :last-child { color: green }` stop matching `#t`. [C155]
- **DM-whitespace-empty** Chrome 155 still treats whitespace-only elements as non-empty, contrary to
  [SEL4 :empty](https://drafts.csswg.org/selectors-4/#the-empty-pseudo): `p { color: green } p:empty { color: red }`
  on `<p id=t> </p>` → green; `<p><!-- c --></p>` *is* empty. Stripping whitespace text nodes makes `:empty`
  start matching. [C155]
- **DM-empty-attribute** `p[class]` matches `class=""`: `p { color: red } p[class] { color: green }` on
  `<p class="">` → green; removing empty attributes breaks it. Same for `[id]`, `[lang=""]`, `[title]`,
  `[style]`, `[hidden]`. [C155]
- **DM-url-attributes** Embedding resources rewrites `src`, `href`, `srcset`, `poster`, `data`, `style`
  attribute values: `img[src$=".png"]`, `a[href^="/"]`, `a[href*="example.com"]`, `[style*="display: none"]`,
  `img[srcset]`, `img[loading=lazy]` change matching. Verified that a `data:` `src` does not match
  `[src$=".png"]` (so a rule that matched live stops matching). [C155]
- **DM-lang** `:lang()` uses the inherited language, which can come from `<meta http-equiv="content-language">`
  (verified: `:lang(de)` matches with `<meta http-equiv="content-language" content="de">`) or the HTTP
  `Content-Language` header, which the saved page loses. `lang=""` means "unknown" and blocks inheritance:
  `<html lang=en>…<div lang=""><p>` → `p:lang(en)` does not match; removing `lang=""` makes it match. [C155]
- **DM-dir** `:dir(rtl)` follows inherited directionality (`<div dir=rtl><p>` matches) and `dir=auto`
  depends on the text content (`<p dir=auto>שלום</p>` matches `:dir(rtl)`); rewriting or truncating text
  changes it. Logical-property mapping (SL-logical-rtl) changes with it. [C155]
- **DM-defined** `x-foo { color: green } x-foo:not(:defined) { color: red }`: once scripts are gone the
  custom element is never defined, so the saved page shows the `:not(:defined)` styling (often
  `visibility: hidden`, [SingleFile#1206](https://github.com/gildas-lormeau/SingleFile/issues/1206)). [C155 for the undefined state]
- **DM-shadow-serialization** Closed shadow roots, `adoptedStyleSheets`, `slotAssignment: "manual"`
  (assignments made with `slot.assign()` are not serializable, so `::slotted()` and slot fallback content
  change), and `delegatesFocus` are lost or must be emulated.
- **DM-frames** Frame documents are separate cascades; `iframe[src*=…]` attribute selectors change when the
  frame is inlined (`srcdoc`).

## 16. State that exists at capture time but not in the saved page (or vice versa)

The pruner sees one state; the saved page is viewed in another. A declaration that loses only because a
state-dependent rule wins at capture time must be kept, and a state-dependent rule that does not match
at capture time must be kept.

- **ST-user-action** `:hover`, `:active`, `:focus`, `:focus-visible`, `:focus-within`: e.g. `input { color: red } input:focus { color: green }`
  with the input focused during capture; deleting `input { color: red }` as losing breaks the unfocused page.
- **ST-form-state** `:checked`, `:indeterminate`, `:default`, `:placeholder-shown`, `:valid`/`:invalid`,
  `:user-valid`/`:user-invalid`, `:autofill` reflect properties, not attributes: `input:checked` follows
  `.checked` (verified), `input:indeterminate` follows `.indeterminate`, which has no attribute at all (verified;
  never serializable). [C155]
- **ST-top-layer** `:modal`, `:popover-open`, `:fullscreen`, `:open` (dialog/details/select), `::backdrop`:
  `showModal()` and `showPopover()` state cannot be expressed in markup (`<dialog open>` is non-modal).
- **ST-media-state** `:playing`, `:paused`, `:seeking`, `:buffering`, `:stalled`, `:muted`, `:volume-locked`,
  `:picture-in-picture`.
- **ST-target** `:target`, `:target-within` follow the URL fragment, which the saved file usually lacks.
- **ST-visited** `document.querySelectorAll(':visited')` returns nothing and `:link` returns every link
  (verified: `0,1` for one link), and `getComputedStyle` reports unvisited styles. So `a:link { color: red } a { color: green }`
  looks like red always wins; deleting `a { color: green }` changes visited links (they fall back to the UA
  visited color). Only screenshots can detect it. [C155 for the query results]
- **ST-custom-state** `:state(foo)` (ElementInternals custom states) and `:defined` depend on scripts.
- **ST-media-features** `@media` on viewport size, `orientation`, `prefers-color-scheme`,
  `prefers-reduced-motion`, `print`, `hover`/`pointer`, `resolution`, `scripting`; `@container` on layout.
  Layer order can depend on them too (LY-viewport-media-order).
- **ST-starting-style** `@starting-style` rules only matter at insertion time (AT-starting-style).
- **ST-animations-transitions** Running animations/transitions override the cascade at capture time
  (IM-anim-beats-inline, IM-transitions-top); compare after they settle or pause them.

## 17. Bugs in other tools (and earlier SingleFile bugs) that map onto pruner cases

Collected from issue trackers and changelogs; "→" is the tool's output. Most are optimizer bugs (merging
or reordering), which a pruner that only deletes cannot commit literally, but each one names a pair of
declarations whose relative order or validity decides the winner. Cases marked [C155] were re-run.

Lessons that carry over directly to a deleting pruner:

- **TL-list-revival** Removing "unmatched" selectors from a list can *revive* a rule the browser dropped:
  `p { color: green } p, p:bogus { color: red }` → green, but pruned to `p { color: red }` → red. Same for
  `u, :does-not-exist`, `p, ::-moz-selection`, `p, :lang("de")` (Chrome 155). From [lightningcss#345](https://github.com/parcel-bundler/lightningcss/issues/345). [C155]
- **TL-emptied-layer** Removing an emptied `@layer a {}` (or a `@layer a, b;` statement) can reorder layers:
  `@layer a { } @layer b { } @layer b { p { color: red } } @layer a { p { color: green } }` → red (order a, b);
  without the empty blocks → green. [cssnano#1544](https://github.com/cssnano/cssnano/issues/1544),
  [lightningcss#571](https://github.com/parcel-bundler/lightningcss/issues/571), [#974](https://github.com/parcel-bundler/lightningcss/issues/974),
  [#1222](https://github.com/parcel-bundler/lightningcss/issues/1222); [cssnano#1655](https://github.com/cssnano/cssnano/issues/1655)
  (`@layer b{…} @layer b;` → block deleted). [C155]
- **TL-loses-here-wins-there** A declaration that loses on one matched element can win on another:
  `.b1, .b3 { margin: 0 !important } .b1 { margin: 1px !important }` ([clean-css#662](https://github.com/clean-css/clean-css/issues/662)
  lost `!important` for `.b3`). Decide per element, delete only if it loses on *every* element it matches,
  in every condition context.
- **TL-var-always-wins-parse** A later `var()` declaration always wins at parse time
  ([cssnano#1682](https://github.com/cssnano/cssnano/issues/1682): `border-color:#fff transparent; border-color:var(--col) transparent`
  → kept `#fff`; [lightningcss#547](https://github.com/parcel-bundler/lightningcss/issues/547), [#1225](https://github.com/parcel-bundler/lightningcss/issues/1225),
  [#572](https://github.com/parcel-bundler/lightningcss/issues/572): `height:60px;height:var(--h)` reordered;
  [clean-css#1060](https://github.com/clean-css/clean-css/issues/1060): `border-left:var(--b) !important` → `none`).
- **TL-unknown-later-value** A later value the browser cannot parse must not displace the earlier one
  ([lightningcss#547](https://github.com/parcel-bundler/lightningcss/issues/547): `color:red;color:newcolorthatdoesntexistyet`
  kept the unknown one). Conversely, fallbacks the *saving* browser ignores are safe to drop only for that
  browser: [clean-css#1043](https://github.com/clean-css/clean-css/issues/1043) (`translateX(-107%)` before
  `translateX(calc(…))`), [#363](https://github.com/clean-css/clean-css/issues/363) (`16px` before `1rem`),
  [#582](https://github.com/clean-css/clean-css/issues/582) (`background-color` before three prefixed gradients),
  [csso#415](https://github.com/css/csso/issues/415) (`overflow:auto;overflow:overlay`), [csso#306](https://github.com/css/csso/issues/306),
  [#365](https://github.com/css/csso/issues/365), [#471](https://github.com/css/csso/issues/471) (`content:"▲";content:"▲"/""`),
  cssnano [#1163](https://github.com/cssnano/cssnano/issues/1163), [#897](https://github.com/cssnano/cssnano/issues/897),
  [#1461](https://github.com/cssnano/cssnano/issues/1461), [#1396](https://github.com/cssnano/cssnano/issues/1396),
  [#846](https://github.com/cssnano/cssnano/issues/846), [#967](https://github.com/cssnano/cssnano/issues/967),
  [#448](https://github.com/cssnano/cssnano/issues/448) (`max()`, `min()`, `oklch()`, `color(display-p3)`, `env()` fallbacks).
- **TL-prefixed-not-alias** [lightningcss#1327](https://github.com/parcel-bundler/lightningcss/issues/1327):
  `backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)` → only the prefixed one kept. In Chrome 155
  `-webkit-backdrop-filter` is not supported at all (`p { backdrop-filter: blur(2px) } p { -webkit-backdrop-filter: none }`
  → `blur(2px)`), whereas `-webkit-transform` *is* an alias of `transform` (SL-name-alias). Aliasing must come
  from the browser, not a table. [C155]
- **TL-important-lost** [clean-css#669](https://github.com/clean-css/clean-css/issues/669) (`margin:0;margin:0 !important` → `margin:0`),
  [#795](https://github.com/clean-css/clean-css/issues/795) (`padding:0 !important;padding-left:3px` → `padding:0 0 0 3px!important`),
  [#675](https://github.com/clean-css/clean-css/issues/675), [lightningcss#1347](https://github.com/parcel-bundler/lightningcss/issues/1347)
  (`.s{overflow:auto !important} .foo{…} .s{overflow:auto}` → `.s{overflow:auto}`), [#1109](https://github.com/parcel-bundler/lightningcss/issues/1109)
  (`h1{color:green !important} … h1{color:red}` → `h1{color:red}`), [css-purge#16](https://github.com/rbtech/css-purge/issues/16)
  (kept the later normal declaration over the earlier `!important`), [css-purge#31](https://github.com/rbtech/css-purge/issues/31) (kept the first duplicate).
- **TL-shorthand-order** Every merge that moves a longhand before a shorthand (or vice versa) is a test of
  shorthand expansion: [clean-css#708](https://github.com/clean-css/clean-css/issues/708), [#616](https://github.com/clean-css/clean-css/issues/616),
  [#587](https://github.com/clean-css/clean-css/issues/587), [#830](https://github.com/clean-css/clean-css/issues/830),
  [#1022](https://github.com/clean-css/clean-css/issues/1022), [#1128](https://github.com/clean-css/clean-css/issues/1128);
  [csso#478](https://github.com/css/csso/issues/478), [#462](https://github.com/css/csso/issues/462), [#429](https://github.com/css/csso/issues/429)
  (`font:inherit` after `font-size`), [#417](https://github.com/css/csso/issues/417), [#267](https://github.com/css/csso/issues/267),
  [#143](https://github.com/css/csso/issues/143); [cssnano#1000](https://github.com/cssnano/cssnano/issues/1000)
  (`border-left` shorthand resets the width), [#1426](https://github.com/cssnano/cssnano/issues/1426), [#1514](https://github.com/cssnano/cssnano/issues/1514)
  and [lightningcss#572](https://github.com/parcel-bundler/lightningcss/issues/572) (`animation` after `animation-timeline`),
  [lightningcss#1084](https://github.com/parcel-bundler/lightningcss/issues/1084) (`transition-behavior`),
  [#1207](https://github.com/parcel-bundler/lightningcss/issues/1207) (`font` after `font-variant-numeric`),
  [#1362](https://github.com/parcel-bundler/lightningcss/issues/1362) (`caret` vs `caret-color`),
  [#504](https://github.com/parcel-bundler/lightningcss/issues/504) (`-webkit-mask` shorthand after `mask-image`),
  [cssnano#1469](https://github.com/cssnano/cssnano/issues/1469) (`all:unset` moved after `-webkit-box-orient`),
  [lightningcss#1099](https://github.com/parcel-bundler/lightningcss/issues/1099) (`scale` folded into `transform`:
  `.menu{transform:translateX(-50%);scale:.8} .menu.open{scale:1}`; `scale`/`rotate`/`translate` are independent properties).
- **TL-equal-specificity-reorder** Merges that move a declaration past an equal-specificity competitor:
  [clean-css#267](https://github.com/clean-css/clean-css/issues/267) (`.n{height:7rem} .np{height:auto} .n{…}` → `.n` moved after `.np`),
  [#551](https://github.com/clean-css/clean-css/issues/551), [#681](https://github.com/clean-css/clean-css/issues/681), [#693](https://github.com/clean-css/clean-css/issues/693);
  [csso#264](https://github.com/css/csso/issues/264) (`.drop{top:-50px} .drop.in{top:0} .drop.out{top:-50px}` → `.drop,.drop.out{…}.drop.in{…}`),
  [#304](https://github.com/css/csso/issues/304), [#411](https://github.com/css/csso/issues/411), [#457](https://github.com/css/csso/issues/457),
  [#385](https://github.com/css/csso/issues/385), [#307](https://github.com/css/csso/issues/307), [#337](https://github.com/css/csso/issues/337);
  [cssnano#1112](https://github.com/cssnano/cssnano/issues/1112); [clean-css#833](https://github.com/clean-css/clean-css/issues/833) and
  [#1075](https://github.com/clean-css/clean-css/issues/1075), [csso#358](https://github.com/css/csso/issues/358) (`@media` blocks hoisted above
  equal-specificity base rules); [cssnano#974](https://github.com/cssnano/cssnano/issues/974) (`@media A{@supports S{…}}` and
  `@media B{@supports S{…}}` merged by the inner rule only).
- **TL-where-zero** [csso#454](https://github.com/css/csso/issues/454): four `:where()` rules of specificity 0
  merged, so order alone decided and changed. [cssnano#1784](https://github.com/cssnano/cssnano/issues/1784),
  [#1797](https://github.com/cssnano/cssnano/issues/1797), [lightningcss#1324](https://github.com/parcel-bundler/lightningcss/issues/1324):
  wrapping a list in `:is()` raises every member to the max specificity (SP-is-max).
  [lightningcss#700](https://github.com/parcel-bundler/lightningcss/issues/700): `&` rewritten to `:scope` inside `@scope`
  changes specificity (0 vs (0,1,0), SC-amp-zero).
- **TL-selector-matching** Purgers' own matchers: [PurgeCSS#978](https://github.com/FullHuman/purgecss/issues/978)
  (`:is(h1,h2,h3)` purged with `<h2>` present), [#1197](https://github.com/FullHuman/purgecss/issues/1197)
  (`.root :not(:where(.unused))` purged though it matches everything), [#1282](https://github.com/FullHuman/purgecss/issues/1282)
  (bare `:hover{}`), [dropcss#65](https://github.com/leeoniya/dropcss/issues/65) (`p:not(.a,.b)`), [#13](https://github.com/leeoniya/dropcss/issues/13)
  (`p:not(:nth-child(n+3))`), [critters#147](https://github.com/GoogleChromeLabs/critters/issues/147) and
  [PurgeCSS#392](https://github.com/FullHuman/purgecss/issues/392) (`[class*=' test-']`), [PurgeCSS#100](https://github.com/FullHuman/purgecss/issues/100)
  (`option[value=""]` rewritten to `[value]`), [UnCSS#351](https://github.com/uncss/uncss/issues/351) (`input:checked ~ label:before` with a checked input),
  [UnCSS#349](https://github.com/uncss/uncss/issues/349) (`:focus` regex also stripped `:focus-within`).
- **TL-state-stripping** Stripping state pseudo-classes to test "could match" must not change the logic:
  WebScrapBook turned `:not(:hover)` into `:not(*)` (commits ef23a748, eab0778f) and also stripped `:root`/`:scope`;
  [beasties#52](https://github.com/danielroe/beasties/issues/52) (`:where(:active,:focus,[data-focused])` → `:where( , , [data-focused])`),
  [#79](https://github.com/danielroe/beasties/issues/79) (`.table > :not(.foo) > *` → `.table >  > *`).
- **TL-media-not** `@media not all and (max-width: …)` is *not* a non-screen query (`not` negates the whole
  query): [SingleFile#1517](https://github.com/gildas-lormeau/SingleFile/issues/1517), [penthouse#195](https://github.com/pocketjoso/penthouse/issues/195).
  Also [csso#476](https://github.com/css/csso/issues/476), [#483](https://github.com/css/csso/issues/483)
  (`(not (any-pointer: fine))`, `calc()` in queries silently removed).
- **TL-name-references** Things referenced by name through `var()` or shorthands: [clean-css#1229](https://github.com/clean-css/clean-css/issues/1229)
  (`@font-face` used via `font-family: var(--s)`), [PurgeCSS#478](https://github.com/FullHuman/purgecss/issues/478)
  (`animation: var(--a)`), [WebScrapBook#145](https://github.com/danny0838/webscrapbook/issues/145), [UnCSS#284](https://github.com/uncss/uncss/issues/284)
  (`animation: 1s bounce 2s`), [UnCSS#188](https://github.com/uncss/uncss/issues/188), [PurgeCSS#166](https://github.com/FullHuman/purgecss/issues/166)
  (second name in a list), [PurgeCSS#518](https://github.com/FullHuman/purgecss/issues/518) (`--a: var(--b)` with `--b` defined later),
  [#998](https://github.com/FullHuman/purgecss/issues/998) (custom property read only by script), [cssnano#171](https://github.com/cssnano/cssnano/issues/171),
  [#720](https://github.com/cssnano/cssnano/issues/720) (same-name `@keyframes` under different conditions),
  [esbuild 0.17.3 #2838](https://github.com/evanw/esbuild/blob/main/CHANGELOG.md) (two `@media` blocks differing only in a custom property name deduped).
- **TL-nesting** [SingleFile#1503](https://github.com/gildas-lormeau/SingleFile/issues/1503) (`div{& > div::after{…}}` dropped),
  [cssnano#1706](https://github.com/cssnano/cssnano/issues/1706) (five `.x{@media(…){prop:…}}` merged into one),
  [lightningcss#1246](https://github.com/parcel-bundler/lightningcss/issues/1246) (base declarations moved under `&:hover`),
  WebScrapBook e2d65e6a (`&` substituted into a selector list without splitting it).
- **TL-logical** [cssnano#1686](https://github.com/cssnano/cssnano/issues/1686) (`border-width:0;border-inline-start-width:1px;border-style:solid`
  → `border-inline-start-width:1px;border:0 solid`), [lightningcss#1179](https://github.com/parcel-bundler/lightningcss/issues/1179)
  (`margin-inline-start` fallback vs a `:dir(rtl)` rule).
- **TL-singlefile-history** Earlier SingleFile pruner bugs, each worth a regression case:
  [#1999](https://github.com/gildas-lormeau/SingleFile/issues/1999) (relative selectors in `@scope` matched as
  full selectors and dropped; a rule losing only to `.x ul, :host-context(.x) ul`, which Firefox drops),
  [#1579](https://github.com/gildas-lormeau/SingleFile/issues/1579), [#1804](https://github.com/gildas-lormeau/SingleFile/issues/1804)
  (anonymous `@layer {}` treated as unlayered: `h1{font-size:34px} @layer{h1{font-size:16px}}` → 34px live,
  16px saved), [#1517](https://github.com/gildas-lormeau/SingleFile/issues/1517) (`@media not all and …`),
  [#1503](https://github.com/gildas-lormeau/SingleFile/issues/1503) (nesting), [#1513](https://github.com/gildas-lormeau/SingleFile/issues/1513)
  (`@namespace`), [#1607](https://github.com/gildas-lormeau/SingleFile/issues/1607) (`<link disabled>`),
  [#1206](https://github.com/gildas-lormeau/SingleFile/issues/1206) (`:not(:defined)` hides everything in the saved page).
- **TL-coverage** DevTools/puppeteer CSS coverage is not a removal oracle: `@font-face` never reported used
  ([puppeteer#4324](https://github.com/puppeteer/puppeteer/issues/4324)), `@media` rules for other viewports reported
  unused ([#4633](https://github.com/puppeteer/puppeteer/issues/4633)), `:hover` rules unused unless hovered.
- **Negative controls** (reported but correct): [cssnano#1717](https://github.com/cssnano/cssnano/issues/1717)
  (`:nth-last-of-type(1)` ≡ `:last-of-type`), [lightningcss#637](https://github.com/parcel-bundler/lightningcss/issues/637)
  (`display:-webkit-flex;display:flex` handled), [cssnano#597](https://github.com/cssnano/cssnano/issues/597)
  (dropping a `px` fallback before `rem` is by design).

## 18. Spec changes and browser deviations to keep in mind

CSSWG resolutions that changed cascade or specificity behaviour recently; a pruner written against an
older model fails the matching cases above.

| Issue | Change | Cases |
|---|---|---|
| [csswg#9740](https://github.com/w3c/csswg-drafts/issues/9740) | `&` in `@scope` = `:where(:scope)`; the scope prelude is no longer the nesting parent | SC-amp-zero |
| [#10196](https://github.com/w3c/csswg-drafts/issues/10196), [#8500](https://github.com/w3c/csswg-drafts/issues/8500) | implicit `:scope` and parentless `&` add no specificity; prelude adds none | SC-prelude-adds-nothing, NE-top-level-amp |
| [#10389](https://github.com/w3c/csswg-drafts/issues/10389) | bare declarations in `@scope` = `:where(:scope)` | SC-decls-zero |
| [#9178](https://github.com/w3c/csswg-drafts/issues/9178) | prelude-less `@scope` in a shadow root scopes to the host | SC-implicit-root |
| [#10042](https://github.com/w3c/csswg-drafts/issues/10042) | `<scope-start>`/`<scope-end>` unforgiving | SV-scope-prelude |
| [#10795](https://github.com/w3c/csswg-drafts/issues/10795), [#10299](https://github.com/w3c/csswg-drafts/issues/10299) | nested `@scope` proximity uses the innermost root only; "sibling-element hops" in the spec text are not counted by Chrome | SC-nested-innermost |
| [#7348](https://github.com/w3c/csswg-drafts/issues/7348) | `@import … scope()` (draft; not in Chrome 155) | SC-import-scope-unsupported |
| [#8738](https://github.com/w3c/csswg-drafts/issues/8738) → [#10234](https://github.com/w3c/csswg-drafts/issues/10234) | declarations after nested rules stay in place as nested declarations rules (Chrome 130+) | NE-trailing-* |
| [#9069](https://github.com/w3c/csswg-drafts/issues/9069) | relative nested selectors include the implied `&`'s specificity | SP-nested-relative |
| [#8662](https://github.com/w3c/csswg-drafts/issues/8662) | `&div` invalid again | SV-nesting-type-after-amp |
| [#7676](https://github.com/w3c/csswg-drafts/issues/7676) | `:has()` and `:nth-child(… of S)` unforgiving | SV-has-unforgiving |
| [#8122](https://github.com/w3c/csswg-drafts/issues/8122) | legacy single-colon pseudo-elements moved into the grammar | PE-legacy-* |
| [#6284](https://github.com/w3c/csswg-drafts/issues/6284) | unlayered styles are the *last* (strongest normal) layer | LY-unlayered-wins |
| [#6407](https://github.com/w3c/csswg-drafts/issues/6407) | `@layer` under false global conditions is not declared; under `@container` always is | LY-false-media-*, LY-container-* |
| [#6404](https://github.com/w3c/csswg-drafts/issues/6404) | name-defining at-rules collide by layer order | LY-keyframes-by-layer |
| [#6522](https://github.com/w3c/csswg-drafts/issues/6522) | no `@layer` blocks between/before `@import` | LY-empty-block-kills-import |
| [#6323](https://github.com/w3c/csswg-drafts/issues/6323), [#10067](https://github.com/w3c/csswg-drafts/issues/10067) | CSS-wide keywords reserved as layer names; Chrome still accepts them | LY-keyword-name |
| [#6659](https://github.com/w3c/csswg-drafts/issues/6659) | presentational hints are their own origin below author | IM-preshint-*, RV-revert-not-noop |
| [#6743](https://github.com/w3c/csswg-drafts/issues/6743) | `revert-layer` in style attributes and keyframes | RV-inline-* |
| [#10443](https://github.com/w3c/csswg-drafts/issues/10443) | `revert-rule` keyword (supported in Chrome 155) | RV-revert-rule |
| [#9149](https://github.com/w3c/csswg-drafts/issues/9149) | position-fallback origin for `@position-try` | IM-position-try-origin |
| [#11263](https://github.com/w3c/csswg-drafts/issues/11263) | nested `@starting-style` ordering (open) | AT-starting-style |
| [#10540](https://github.com/w3c/csswg-drafts/issues/10540) | tree-scoped names (`@keyframes` etc.) across shadow boundaries | SH-names-tree-scoped |
| [#6253](https://github.com/w3c/csswg-drafts/issues/6253) | serialization of pending-substitution longhands | SS-csstext-loss |
| [#10209](https://github.com/w3c/csswg-drafts/issues/10209), [#10395](https://github.com/w3c/csswg-drafts/issues/10395) | `inset-area` → `position-area`, `position-try-options` → `position-try-fallbacks`; the old names are invalid in Chrome 155 | DV-invalid-later |

Chrome 155 deviations from the current drafts found while verifying (each is a case where a spec-faithful
pruner disagrees with the browser): `:empty` does not ignore whitespace (DM-whitespace-empty); `:lang()` takes no
strings or wildcards (SV-lang-string); CSS-wide keywords accepted as layer names (LY-keyword-name);
`to (:scope)` empties a scope (SC-to-scope-empty); `@import … scope()` unsupported; `:-webkit-any()` has flat
(0,1,0) specificity; specificity components clamp at 255.

## 19. Blind spots of a computed-style diff

These break the saved page without changing `getComputedStyle` on the elements of the reopened page at
the default viewport, so the differential suite needs extra probes (screenshots, other viewports, forced
states, pseudo-element arguments):

- `:visited` (computed styles always report unvisited; history is partitioned and a reopened `file:` page
  has none), ST-visited.
- Pseudo-elements unless queried explicitly (`getComputedStyle(el, '::before')`, `::marker`, `::placeholder`,
  `::selection`, `::first-line`, `::first-letter`, `::backdrop`, `::file-selector-button`, `::details-content`,
  `::picker(select)`, `::scroll-marker`, `::part()` targets inside shadow roots), and properties a pseudo-element
  ignores (`::marker` only honours a whitelist).
- Other media and container contexts: `@media print`, other widths, `prefers-color-scheme`, `scripting`,
  container sizes; layer order can depend on them (LY-viewport-media-order).
- Interaction states: `:hover`, `:focus*`, `:active`, `:checked` toggled later, `:open`, `:popover-open`,
  `:target`; `@scope (.a:hover)` roots.
- Time: `@starting-style`, transitions, animations (compare with animations paused or finished),
  `@position-try` fallbacks not chosen at the tested size.
- Document mode: a quirks page reopened in no-quirks mode (or inside `srcdoc`) changes class matching and
  quirky values everywhere at once.
- Stylesheets that apply in only one of the two pages: disabled sheets and alternate sets re-enabled by
  serialization, `<noscript>` styles under scripting-disabled viewing, CSP-blocked styles that come back
  when the CSP is gone.

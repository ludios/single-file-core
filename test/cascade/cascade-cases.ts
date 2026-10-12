// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// The cascade as the browser sorts it, one page per rule, through the round trip. The cases follow
// research-cascade-pitfalls.md, the catalogue of what an unused-CSS pruner gets wrong, and carry its
// identifiers; each was measured in Chrome 155 as written there. No case says which value wins: the
// browser that loads the page says, and the saved page has to agree with it. Where a case needs the
// pass to be wrong in one direction, the markup is arranged so that the wrong choice shows: a
// declaration the pass thinks beaten is the one the browser uses, or a rule the pass thinks dead is
// the one that applies.
import { runCases, page } from "./common.ts";
import { ALL_PASSES_OPTIONS } from "./harness.ts";
import type { Case } from "./common.ts";

const T = "<p id=\"t\" class=\"c\">t</p>";

const specificity: Case[] = [
	{ name: "SP-is-max :is() counts its most specific argument", html: page(":is(p, #nope){color:green}p.c{color:red}", T) },
	{ name: "SP-not-max :not() with a list counts its most specific argument", html: page(":not(.a, #b){color:green}p.c.d{color:red}", "<p id=\"t\" class=\"c d\">t</p>") },
	{ name: "SP-not-complex :not(div p) counts the complex selector", html: page("p.c{color:red}p:not(div p){color:green}", T) },
	{ name: "SP-has-max :has() counts its most specific argument", html: page("div:has(> span, #nope){color:green}div.c.d{color:red}", "<div id=\"t\" class=\"c d\"><span>x</span></div>") },
	{ name: "SP-nth-of :nth-child(of S) is one pseudo-class plus the max of S", html: page("li:nth-child(1 of .a, #nope){color:green}li.a.b.c{color:red}", "<ul><li id=\"t\" class=\"a b c\">x</li></ul>") },
	{ name: "SP-where-zero :where() adds nothing", html: page("p:where(#t, .c){color:red}p{color:green}", T) },
	{ name: "SP-forgiving-invalid-zero an invalid item in :is() counts zero", html: page(":is(.c, #t:bogus){color:red}p.c{color:green}", T) },
	{ name: "SP-webkit-any :-webkit-any() is a flat pseudo-class", html: page(":-webkit-any(#t){color:red}p.c{color:green}", T) },
	{ name: "SP-clamp-255 specificity components clamp at 255", html: page(".a".repeat(300) + "{color:red}" + ".a".repeat(256) + "{color:green}", "<p id=\"t\" class=\"a\">t</p>") },
	{ name: "SP-clamp-no-carry clamping does not carry into the next component", html: page("#t{color:green}" + ".a".repeat(256) + "{color:red}", "<p id=\"t\" class=\"a\">t</p>") },
	{ name: "SP-root-vs-html :root beats html", html: page(":root{color:green}html{color:red}", T) },
	{ name: "SP-attr-id an attribute selector on id is a class", html: page("#t{color:green}[id=t][id=t][id=t]{color:red}", T) },
	{ name: "SP-ns-prefix a namespace prefix adds nothing", html: page("@namespace h url(http://www.w3.org/1999/xhtml);h|p{color:red}p{color:green}", T) },
	{ name: "SP-nested-relative a relative nested selector includes the implied &", html: page(".a{> .b{color:green}}.x.b{color:red}", "<div class=\"a\"><p id=\"t\" class=\"b x\">t</p></div>") },
	{ name: "SP-nested-relative swapped", html: page(".x.b{color:red}.a{> .b{color:green}}", "<div class=\"a\"><p id=\"t\" class=\"b x\">t</p></div>") }
];

const validity: Case[] = [
	{ name: "SV-list-one-invalid one invalid selector drops the list", html: page("p{color:green}p, p:bogus{color:red}", T) },
	{ name: "SV-moz-selection a vendor pseudo-element drops the list in Chrome", html: page("p{color:green}p, ::-moz-selection{color:red}", T) },
	{ name: "SV-moz-any a vendor pseudo-class drops the list in Chrome", html: page("p{color:green}p, :-moz-any(p){color:red}", T) },
	{ name: "SV-webkit-unknown-pe-valid an unknown ::-webkit- pseudo-element is valid", html: page("p{color:red}p, ::-webkit-bogus{color:green}", T) },
	{ name: "SV-webkit-functional-invalid an unknown functional ::-webkit- pseudo-element is not", html: page("p{color:green}p, ::-webkit-bogus(x){color:red}", T) },
	{ name: "SV-is-forgiving :is() drops its invalid item and keeps the rule", html: page("p.c{color:red}p:is(.c, :bogus){color:green}", T) },
	{ name: "SV-is-pseudo-element :is(::before) is valid and empty", html: page("p{color:red}p, p:is(::before){color:green}", T) },
	{ name: "SV-is-unknown-list :is(:bogus) keeps the list", html: page("p{color:red}p, :is(:bogus){color:green}", T) },
	{ name: "SV-legacy-colon-only-four :selection is not a legacy pseudo-element", html: page("p{color:green}p, p:selection{color:red}", T) },
	{ name: "SV-has-unforgiving :has() is not forgiving", html: page("p{color:green}p:has(span, :bogus){color:red}", "<p id=\"t\"><span>t</span></p>") },
	{ name: "SV-nth-of-unforgiving of S is not forgiving", html: page("li{color:green}li:nth-child(1 of .a, :bogus){color:red}", "<ul><li id=\"t\" class=\"a\">x</li></ul>") },
	{ name: "SV-has-nested :has() inside :has() is invalid", html: page("p{color:green}p:has(:has(span)){color:red}", "<p id=\"t\"><span>t</span></p>") },
	{ name: "SV-has-pseudo-element :has(::before) is invalid", html: page("p{color:green}p:has(::before){color:red}", T) },
	{ name: "SV-lang-string :lang(\"de\") is rejected by Chrome", html: page("p{color:green}p, :lang(\"de\"){color:red}", "<p id=\"t\" lang=\"de\">t</p>") },
	{ name: "SV-nesting-type-after-amp &p is invalid", html: page("p{color:green;&p{color:red}}", T) },
	{ name: "SV-undeclared-ns an undeclared namespace prefix drops the rule", html: page("p{color:green}x|p{color:red}", T) },
	{ name: "SV-attr-flags case-insensitive attribute flag", html: page("p{color:red}[data-x=\"ABC\" i]{color:green}", "<p id=\"t\" data-x=\"abc\">t</p>") },
	{ name: "SV-attr-flags case-sensitive attribute flag", html: page("p{color:green}[data-x=\"ABC\" s]{color:red}", "<p id=\"t\" data-x=\"abc\">t</p>") },
	{ name: "SV-attr-flags type attribute is case-insensitive in HTML", html: page("input{color:red}[type=\"CHECKBOX\"]{color:green}", "<input id=\"t\" type=\"checkbox\">") },
	{ name: "SV-scope-prelude an invalid scope start drops the block", html: page("p{color:green}@scope (.a, :bogus){p{color:red}}", "<div class=\"a\">" + T + "</div>") },
	{ name: "SV-scope-prelude an invalid scope end drops the block", html: page("p{color:green}@scope (.a) to (.b, :bogus){p{color:red}}", "<div class=\"a\">" + T + "</div>") }
];

const pseudoElements: Case[] = [
	{ name: "PE-first-letter is its own target", html: page("#t::first-letter{color:green}p{color:green}#t{color:red}", T) },
	{ name: "PE-before-not-element a ::before rule does not beat the element's rule", html: page("p{color:green}#t::before{content:'x';color:red}", T) },
	{ name: "PE-legacy-colon-same-target :before and ::before are one target", html: page("#t::before{content:'x';color:red}p:before{color:blue}p#t:before{color:green}", T) },
	{ name: "PE-legacy-colon-order :first-letter ties with ::first-letter", html: page("p:first-letter{color:red}p::first-letter{color:green}", T) },
	{ name: "PE-amp-in-pseudo-rule & inside a pseudo-element rule matches nothing", html: page("#t::before{content:\"x\";padding-left:1em;& {padding-left:3px}}", T) },
	{ name: "PE-nested-decls-pseudo bare declarations in a nested group rule apply to the pseudo-element", html: page("#t::before{content:'x';color:red;@media all{color:green}}", T) },
	{ name: "PE-legacy-aliases ::-webkit-input-placeholder shares the ::placeholder cascade", html: page("input::placeholder{color:red}input::-webkit-input-placeholder{color:green}", "<input id=\"t\" placeholder=\"p\">") },
	{ name: "PE-first-line is its own target", html: page("p::first-line{color:green}#t{color:red}", T) },
	{ name: "PE-marker inherits from the li", html: page("li{color:green}li::marker{color:inherit}", "<ul><li id=\"t\">x</li></ul>") },
	{ name: "PE-placeholder is its own target", html: page("input{color:red}input::placeholder{color:green}", "<input id=\"t\" placeholder=\"p\">") }
];

const SHADOW = (host: string, css: string, inner: string): string => host.replace(">", "><template shadowrootmode=\"open\"><style>" + css + "</style>" + inner + "</template>");

const shadow: Case[] = [
	{ name: "SH-host-arg-spec :host(X) adds the argument", html: page("", SHADOW("<div id=\"h\" class=\"x\"></div>", ":host(.x){color:green}:host{color:red}", "s")) },
	{ name: "SH-outer-beats-host the outer tree beats :host", html: page("div{color:green}", SHADOW("<div id=\"h\" class=\"x\"></div>", ":host(#h.x.x.x){color:red}", "s")) },
	{ name: "SH-host-important the inner tree wins for !important", html: page("#h{color:red !important}", SHADOW("<div id=\"h\"></div>", ":host{color:green !important}", "s")) },
	{ name: "SH-host-vs-style-attr the host's style attribute beats :host", html: page("", SHADOW("<div id=\"h\" style=\"color: green\"></div>", ":host{color:red}", "s")) },
	{ name: "SH-host-important-vs-inline :host !important beats the host's inline !important", html: page("", SHADOW("<div id=\"h\" style=\"color: red !important\"></div>", ":host{color:green !important}", "s")) },
	{ name: "SH-outer-beats-slotted the outer tree beats ::slotted", html: page("span{color:green}", SHADOW("<div id=\"h\"><span id=\"t\" class=\"a\">t</span></div>", "::slotted(span#t.a.a){color:red}", "<slot></slot>")) },
	{ name: "SH-slotted-important ::slotted !important beats the outer !important", html: page("#t{color:red !important}", SHADOW("<div id=\"h\"><span id=\"t\">t</span></div>", "::slotted(span){color:green !important}", "<slot></slot>")) },
	{ name: "SH-slotted-spec ::slotted(.a) beats ::slotted(*)", html: page("", SHADOW("<div id=\"h\"><span id=\"t\" class=\"a\">t</span></div>", "::slotted(.a){color:green}::slotted(*){color:red}", "<slot></slot>")) },
	{ name: "SH-part-outer-wins an outer ::part rule beats the inner rule", html: page("#h::part(p){color:green}", SHADOW("<div id=\"h\"></div>", "#t.a.a.a{color:red}", "<span id=\"t\" class=\"a\" part=\"p\">t</span>")) },
	{ name: "SH-part-beats-inline-style an outer ::part rule beats the part's style attribute", html: page("#h::part(p){color:green}", SHADOW("<div id=\"h\"></div>", "", "<span part=\"p\" style=\"color: red\">t</span>")) },
	{ name: "SH-part-inner-important the inner !important beats the outer ::part !important", html: page("#h::part(p){color:red !important}", SHADOW("<div id=\"h\"></div>", "span{color:green !important}", "<span part=\"p\">t</span>")) },
	{ name: "SH-part-defined a :defined after ::part keeps its rule", html: page("#h::part(p):defined{color:green}", SHADOW("<div id=\"h\"></div>", "span{color:red}", "<span part=\"p\">t</span>")) },
	{ name: "SH-doc-rules-dont-enter document rules do not match in the shadow tree", html: page("#h span{color:red}span{color:red}", SHADOW("<div id=\"h\"></div>", "span{color:green}", "<span>t</span>")) },
	{ name: "SH-disabled-sheet a disabled sheet of a shadow tree does not apply", html: page("", SHADOW("<div id=\"h\"></div>", "span{color:green}", "<style>#t{color:red}</style><span id=\"t\">t</span>") + "<script>document.getElementById(\"h\").shadowRoot.styleSheets[1].disabled = true</script>") },
	{ name: "SH-adopted-disabled a disabled adopted sheet of a shadow tree does not apply", html: page("", SHADOW("<div id=\"h\"></div>", "span{color:green}", "<span id=\"t\">t</span>") + "<script>const sheet = new CSSStyleSheet(); sheet.replaceSync(\"#t{color:red}\"); sheet.disabled = true; document.getElementById(\"h\").shadowRoot.adoptedStyleSheets = [sheet];</script>") },
	{ name: "SH-inherit-from-slot a slotted child inherits from the slot", html: page("#h{color:red}", SHADOW("<div id=\"h\"><span id=\"t\">t</span></div>", "slot{color:green}", "<slot></slot>")) },
	{ name: "SH-host-context :host-context(X) adds the argument", html: page("", "<section class=\"dark\">" + SHADOW("<div id=\"h\"></div>", ":host-context(.dark){color:green}:host(div){color:red}", "s") + "</section>") },
	{ name: "SH-layers-per-tree layer order is per tree", html: page("@layer b, a;", SHADOW("<div id=\"h\"></div>", "@layer a{span{color:red}}@layer b{span{color:green}}", "<span>t</span>")) },
	{ name: "SH-revert-layer-to-host revert-layer from the outer tree lands on :host", html: page("#h{color:red;color:revert-layer}", SHADOW("<div id=\"h\"></div>", ":host{color:green}", "s")) },
	{ name: "SH-part-revert-layer falls back to the inner tree's rule", html: page("#h::part(p){color:revert-layer}", SHADOW("<div id=\"h\"></div>", "span{color:green}", "<span part=\"p\">t</span>")) },
	{ name: "SH-part-revert reverts past the inner tree too", html: page("#h::part(p){color:revert}", SHADOW("<div id=\"h\"></div>", "span{color:red}", "<span part=\"p\">t</span>")) },
	{ name: "SH-slotted-nested ::slotted() matches what a slot assigned to the slot carries", html: page("", SHADOW("<div id=\"h\"><span id=\"t\" class=\"a\">t</span><span class=\"b\">u</span></div>", "::slotted(.a){background:green}", SHADOW("<div><slot></slot></div>", "::slotted(.a){color:green}::slotted(.b){color:green}", "<slot></slot>"))) },
	{ name: "SH-slotted-details-content ::slotted(details)::details-content", html: page("", SHADOW("<div id=\"h\"><details open><summary>s</summary><span id=\"t\">t</span></details></div>", "::slotted(details)::details-content{color:red}.a ::slotted(details)::details-content{color:green}", "<div class=\"a\"><slot></slot></div>")) },
	{ name: "SH-closed-root a closed root a script attaches is saved", html: page("", "<div id=\"h\"><span id=\"t\">t</span></div><script>document.getElementById(\"h\").attachShadow({ mode: \"closed\" }).innerHTML = \"<style>::slotted(span){color:green}</style><slot></slot>\";</script>") },
	{ name: "SH-adopted-after an adopted sheet comes after the tree's style elements", html: page("", SHADOW("<div id=\"h\"></div>", "span{color:red}", "<span id=\"t\">t</span>") + "<script>const sheet = new CSSStyleSheet(); sheet.replaceSync(\"span{color:green}\"); document.getElementById(\"h\").shadowRoot.adoptedStyleSheets = [sheet];</script>") },
	{ name: "SH-adopted-last-child an adopted sheet leaves the last child in place", html: page("", SHADOW("<div id=\"h\"></div>", "span{color:red}", "<span>s</span><span id=\"t\">t</span>") + "<script>const s = new CSSStyleSheet(); s.replaceSync(\"span:last-child{color:green}\"); document.getElementById(\"h\").shadowRoot.adoptedStyleSheets = [s]</script>") },
	{ name: "SS-adopted-last-child a document adopted sheet leaves the body's last child in place", html: page("p{color:red}", "<p>u</p>" + T + "<script>const s = new CSSStyleSheet(); s.replaceSync(\"body > p:last-child{color:green}\"); document.adoptedStyleSheets = [s]</script>") },
];

const nesting: Case[] = [
	{ name: "NE-amp-is-max & takes the most specific parent selector", html: page("#a, b{& c{color:green}}.foo c{color:red}", "<b class=\"foo\"><c id=\"t\">t</c></b>") },
	{ name: "NE-amp-excludes-pseudo & leaves pseudo-element selectors out", html: page("#x::before, .b{& span{color:red}}.c span{color:green}", "<div class=\"b c\"><span id=\"t\">t</span></div>") },
	{ name: "NE-trailing-decls-spec trailing declarations take the matched selector's specificity", html: page("#nomatch, .c{color:red;& {color:green}color:red;}", T) },
	{ name: "NE-trailing-order trailing declarations come after the nested rule", html: page("p{color:red;& {color:red}color:green;}", T) },
	{ name: "NE-nested-after-parent a trailing declaration beats the nested rule", html: page("p{& {color:green}color:red;}", T) },
	{ name: "NE-nested-after-parent a nested rule beats the leading declarations", html: page("p{color:red;& {color:green}}", T) },
	{ name: "NE-where-amp :where(&) adds nothing", html: page("p{color:green;:where(&){color:red}}", T) },
	{ name: "NE-media-bare-decls bare declarations in a nested @media take the matched selector's specificity", html: page("#nomatch, .c{color:red;@media all{color:red;}color:green;}", T) },
	{ name: "NE-nested-scope-decls bare declarations in a nested @scope are :where(:scope)", html: page(".c{div:where(&){color:green}@scope (&){color:red}}", "<div id=\"t\" class=\"c\">t</div>") },
	{ name: "NE-top-level-amp a top-level & is :scope with zero specificity", html: page("& {color:red}:where(&){color:green}", T) },
	{ name: "NE-relative a relative nested selector", html: page(".a{> span{color:green}}span{color:red}", "<div class=\"a\"><span id=\"t\">t</span></div>") },
	{ name: "NE-amp-not-first & after a compound", html: page(".b .a{color:red}.a{.b &{color:green}}", "<div class=\"b\"><p id=\"t\" class=\"a\">t</p></div>") },
	{ name: "NE-layer-statement-ignored a nested @layer statement is dropped", html: page(".a{@layer theme, base;}@layer base, theme;.a{@layer theme{& {color:green}}}@layer base{.a{color:red}}", "<p id=\"t\" class=\"a\">t</p>") },
	{ name: "NE-layer-statement-ignored in a nested @container", html: page(".a{@container (width > 0){@layer y, x;}}@layer x{p{color:red}}@layer y{p{color:green}}", T) },
	{ name: "NE-layer-statement-ignored in a nested @layer block", html: page(".a{@layer z{@layer y, x;}}@layer z.x{p{color:red}}@layer z.y{p{color:green}}", T) },
	{ name: "NE-layer-statement-in-nested-scope a @layer statement in a @scope nested in a style rule counts", html: page(".a{@scope (.b){@layer y, x;}}@layer x{p{color:green}}@layer y{p{color:red}}", T) },
	{ name: "NE-emptied-layer-in-rule an emptied @layer block nested in a style rule keeps its place", html: page(".a{@layer x{.absent{color:red}}}@layer y{.one{color:green}}@layer x{p{color:red}}", "<div class=\"a\"><p id=\"t\" class=\"one\">t</p><p>u</p></div>") },
	{ name: "NE-at-nest @nest is an unknown at-rule", html: page("p{color:green;@nest & {color:red}}", T) },
	{ name: "NE-amp-list & substituted into a selector list", html: page(".a, .b{& > span{color:green}}span{color:red}", "<div class=\"b\"><span id=\"t\">t</span></div>") },
	{ name: "NE-nested-media-in-nested a nested at-rule in a nested rule", html: page(".a{& p{color:red;@media screen{color:green}}}", "<div class=\"a\">" + T + "</div>") },
	{ name: "NE-empty-rule-splits-decls an empty nested rule splits the declarations around it", html: page("p{color:red}#t{color:green;.x{}color:red;color:revert-rule}", T) },
	{ name: "NE-empty-rule-splits-decls a nested rule that matches nothing", html: page("p{color:red}#t{color:green;.x{color:blue}color:red;color:revert-rule}", T) },
	{ name: "NE-empty-rule-splits-decls a nested rule whose declarations all lose", html: page("p{color:red}#t{color:green;& b{color:blue}color:red;color:revert-rule}", "<p id=\"t\">t <b style=\"color: orange\">b</b></p>") },
	{ name: "NE-empty-rule-splits-decls a nested at-rule whose rules match nothing", html: page("p{color:red}#t{color:green;@media screen{.x{color:blue}}color:red;color:revert-rule}", T) },
	{ name: "NE-dropped-rule-splits-nothing an unknown at-rule between declarations", html: page("p{color:blue}#t{color:green;@bogus{}color:red;color:revert-rule}", T) },
	{ name: "NE-dropped-rule-splits-nothing an invalid selector between declarations", html: page("p{color:blue}#t{color:green;.x:bogus{}color:red;color:revert-rule}", T) },
	{ name: "NE-nested-pseudo-element a nested rule with a pseudo-element selector", html: page(".c{b::before{content:\"x\";color:green}}b::before{color:red}", "<p id=\"t\" class=\"c\">t<b>u</b></p>") },
	{ name: "NE-nested-pseudo-element a pseudo-element of a descendant", html: page(".c{b ::before{content:\"x\"}}", "<p id=\"t\" class=\"c\"><b><i>u</i></b></p>") },
];

const layers: Case[] = [
	{ name: "LY-unlayered-wins", html: page("@layer a{#t{color:red}}p{color:green}", T) },
	{ name: "LY-first-mention a statement sets the order", html: page("@layer b, a;@layer a{p{color:green}}@layer b{p.c{color:red}}", T) },
	{ name: "LY-important-inverted", html: page("@layer a{p{color:green !important}}@layer b{#t{color:red !important}}#t{color:red !important}", T) },
	{ name: "LY-important-vs-inline a layered !important beats inline normal", html: page("@layer a{p{color:green !important}}", "<p id=\"t\" style=\"color: red\">t</p>") },
	{ name: "LY-important-vs-inline inline !important beats layered !important", html: page("@layer a{p{color:red !important}}", "<p id=\"t\" style=\"color: green !important\">t</p>") },
	{ name: "LY-anon-distinct", html: page("@layer{p.c{color:red}}@layer{p{color:green}}", T) },
	{ name: "LY-import-anon two anonymous import layers", html: page("@import url(a.css) layer;@import url(b.css) layer;", T), files: { "a.css": "p.c{color:red}", "b.css": "p{color:green}" } },
	{ name: "LY-nested-name a.b and b are different layers", html: page("@layer a{@layer b{p.c{color:red}}}@layer b{p{color:green}}", T) },
	{ name: "LY-dotted-same a.b is a { b }", html: page("@layer a.b{p{color:red}}@layer a{@layer b{p{color:green}}}", T) },
	{ name: "LY-implicit-sublayer", html: page("@layer a{p{color:green}@layer x{p.c{color:red}}}", T) },
	{ name: "LY-false-media-no-order @media not all", html: page("@media not all{@layer b{}}@layer a{p{color:red}}@layer b{p{color:green}}", T) },
	{ name: "LY-false-media-no-order @supports false", html: page("@supports (bogus: 1){@layer b{}}@layer a{p{color:red}}@layer b{p{color:green}}", T) },
	{ name: "LY-false-media-no-order @media print statement", html: page("@media print{@layer b;}@layer a{p{color:red}}@layer b{p{color:green}}", T) },
	{ name: "LY-container-always-counts a false container query still declares the layer", html: page("@container (width > 99999px){@layer b{}}@layer a{p{color:green}}@layer b{p{color:red}}", T) },
	{ name: "LY-scope-and-starting-style-count @scope declares a layer", html: page("@scope (.nomatch){@layer b{}}@layer a{p{color:green}}@layer b{p{color:red}}", T) },
	{ name: "LY-scope-and-starting-style-count @starting-style declares a layer", html: page("@starting-style{@layer b{}}@layer a{p{color:green}}@layer b{p{color:red}}", T) },
	{ name: "LY-failed-import-keeps-layer a failed import still declares its layer", html: page("@import url(missing.css) layer(a);@layer b{p{color:green}}@layer a{p{color:red}}", T) },
	{ name: "LY-import-conditions-gate-layer print", html: page("@import url(empty.css) layer(b) print;@layer a{p{color:red}}@layer b{p{color:green}}", T), files: { "empty.css": "" } },
	{ name: "LY-import-conditions-gate-layer false supports", html: page("@import url(empty.css) layer(b) supports(bogus: 1);@layer a{p{color:red}}@layer b{p{color:green}}", T), files: { "empty.css": "" } },
	{ name: "LY-import-inline-wrapping a print import into a layer", html: page("@import url(a.css) layer(b) print;@layer a{p{color:red}}@layer b{p{color:green}}", T), files: { "a.css": "p{color:blue}" } },
	{ name: "LY-statement-before-import", html: page("@layer b;@import url(a.css) layer(a);@layer b{p{color:red}}", T), files: { "a.css": "p{color:green}" } },
	{ name: "LY-import-after-block an import after a layer block is ignored", html: page("@layer a{p{color:green}}@import url(a.css);", T), files: { "a.css": "p{color:red}" } },
	{ name: "LY-cross-sheet", html: "<!DOCTYPE html><html><head><style>@layer b, a;</style><style>@layer a{p{color:green}}@layer b{p.c{color:red}}</style></head><body>" + T + "</body></html>" },
	{ name: "LY-keyword-name Chrome accepts a CSS-wide keyword as a layer name", html: page("p{color:green}@layer initial{p{color:red !important}}", T) },
	{ name: "LY-keyframes-by-layer", html: page("@layer framework, override;@layer override{@keyframes k{from, to{color:green}}}@layer framework{@keyframes k{from, to{color:red}}}p{animation:k 10s paused}", T) },
	{ name: "LY-property-by-layer", html: page("@layer a, b;@layer b{@property --c{syntax:'<color>';inherits:false;initial-value:green}}@layer a{@property --c{syntax:'<color>';inherits:false;initial-value:red}}p{color:var(--c)}", T) },
	{ name: "LY-keyframes-last-wins unlayered duplicates", html: page("@keyframes k{from, to{color:red}}@keyframes k{from, to{color:green}}p{animation:k 10s paused}", T) },
	{ name: "LY-empty-block-kills-import a layer block before an import invalidates it", html: page("@layer a{}@import url(a.css);p{color:red}", T), files: { "a.css": "p{color:green}" } },
	{ name: "LY-statement-keeps-import", html: page("@layer a;@import url(a.css);p{color:red}", T), files: { "a.css": "p{color:green}" } }
];

const keywords: Case[] = [
	{ name: "RV-revert-layer-prev", html: page("@layer a{p{color:green}}@layer b{p{color:red}p{color:revert-layer}}", T) },
	{ name: "RV-revert-layer-from-unlayered", html: page("@layer a{p{color:green}}p{color:red;color:revert-layer}", T) },
	{ name: "RV-revert-layer-important skips the normal declarations of later layers", html: page("@layer z, a, b;@layer z{p{color:green}}@layer a{p{color:revert-layer !important}}@layer b{p{color:red}}p{color:red}", T) },
	{ name: "RV-inline-revert-layer", html: page("p{color:green}", "<p id=\"t\" style=\"color: red; color: revert-layer\">t</p>") },
	{ name: "RV-inline-important-revert-layer reverts the element's own styles", html: page("p{color:green}", "<p id=\"t\" style=\"color: red; color: blue !important; color: revert-layer !important\">t</p>") },
	{ name: "RV-inline-important-revert-layer keeps important author rules", html: page("p{color:green !important}p{color:red}", "<p id=\"t\" style=\"color: revert-layer !important\">t</p>") },
	{ name: "RV-all-revert-layer", html: page("@layer a{p{color:green}}p{color:red;all:revert-layer}", T) },
	{ name: "RV-revert-skips-all-author", html: page("body{color:blue}@layer a{p{color:red}}p{color:revert}", T) },
	{ name: "RV-revert-not-noop revert on a presentational hint", html: page("img{width:revert;height:revert}", "<img id=\"t\" width=\"44\" height=\"33\" src=\"s.svg\">"), files: { "s.svg": "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><rect width='60' height='60' fill='green'/></svg>" } },
	{ name: "RV-revert-layer-to-hint revert-layer rolls back onto the attribute", html: page("img{width:revert-layer}", "<img id=\"t\" width=\"44\" height=\"33\" src=\"s.svg\">"), files: { "s.svg": "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><rect width='60' height='60' fill='green'/></svg>" } },
	{ name: "RV-logical-pair reverting one member reverts both", html: page("@layer one{div{height:100px}}@layer two{div{height:200px}div{block-size:revert-layer}}", "<div id=\"t\">t</div>") },
	{ name: "RV-revert-rule ignores the whole current rule", html: page("p{color:green}p{color:red;color:revert-rule}", T) },
	{ name: "RV-revert-rule in a layer reverts to the previous rule only", html: page("@layer a{p{color:green}}@layer b{p{color:red}p{color:revert-rule}}", T) },
	{ name: "RV-display-initial is inline", html: page("div{display:initial}", "<div id=\"t\">t</div>") },
	{ name: "RV-display-revert is block", html: page("div{display:inline}div{display:revert}", "<div id=\"t\">t</div>") },
	{ name: "RV-unset inherits", html: page("body{color:green}p{color:red}p{color:unset}", T) },
	{ name: "RV-all-revert-ua", html: page("a{color:red}a{all:revert}", "<a id=\"t\" href=\"#\">t</a>") },
	{ name: "RV-inherit-noninherited", html: page("div{border:3px solid green}p{border:1px solid red}p{border:inherit}", "<div>" + T + "</div>") },
	{ name: "RV-all-skips all does not reset direction or custom properties", html: page("p{direction:rtl;--x:green}p{all:initial}p{color:var(--x)}", T) }
];

const NESTED = "<div class=\"a\"><div class=\"b\"><span id=\"t\">t</span></div></div>";

const scope: Case[] = [
	{ name: "SC-proximity-beats-order", html: page("@scope (.b){span{color:green}}@scope (.a){span{color:red}}", NESTED) },
	{ name: "SC-specificity-beats-proximity", html: page("@scope (.a){span[id]{color:green}}@scope (.b){span{color:red}}", NESTED) },
	{ name: "SC-scoped-beats-unscoped", html: page("@scope (.a){span{color:green}}span{color:red}", NESTED) },
	{ name: "SC-prelude-adds-nothing", html: page("@scope (#r){span{color:red}}#r span{color:green}", "<div id=\"r\"><span id=\"t\">t</span></div>") },
	{ name: "SC-amp-zero", html: page("@scope (#r){& span{color:red}}@scope (#r){span{color:green}}", "<div id=\"r\"><span id=\"t\">t</span></div>") },
	{ name: "SC-scope-pc", html: page("@scope (#r){:scope span{color:green}}@scope (#r){span{color:red}}", "<div id=\"r\"><span id=\"t\">t</span></div>") },
	{ name: "SC-root-not-self the root does not match itself", html: page("p{color:green}@scope (.a){.a{color:red}}", "<p id=\"t\" class=\"a\">t</p>") },
	{ name: "SC-root-not-self :scope matches the root", html: page("p{color:red}@scope (.a){:scope{color:green}}", "<p id=\"t\" class=\"a\">t</p>") },
	{ name: "SC-limit-excluded", html: page("span{color:green}@scope (.a) to (.b){span{color:red}}", NESTED) },
	{ name: "SC-limit-excluded the limit itself", html: page(".b{color:green}@scope (.a) to (.b){.b{color:red}}", NESTED) },
	{ name: "SC-limit-children to (.b > *) keeps .b in scope", html: page(".b{color:red}@scope (.a) to (.b > *){.b{color:green}span{color:red}}", NESTED) },
	{ name: "SC-to-scope-empty to (.a) never matches the root", html: page("@scope (.a) to (.a){span{color:green}}span{color:red}", NESTED) },
	{ name: "SC-to-scope-empty to (:scope) matches nothing", html: page("span{color:green}@scope (.a) to (:scope){span{color:red}}", NESTED) },
	{ name: "SC-any-limit", html: page("span{color:green}@scope (.a) to (.b, .c){span{color:red}}", NESTED) },
	{ name: "SC-limit-as-amp & in a nested rule may be a limit element", html: page("@scope (.b) to (.c){:scope .c{& + .a{color:green}}}.a{color:red}", "<div class=\"b\"><div class=\"c\"></div><p id=\"t\" class=\"a\">t</p></div>") },
	{ name: "SC-sibling-never the subject must be inside the scope", html: page("p{color:green}@scope (.a){:scope + p{color:red}}", "<div class=\"a\"></div>" + T) },
	{ name: "SC-relative-child", html: page("@scope (.a){> span{color:green}}span{color:red}", "<div class=\"a\"><span id=\"t\">t</span><div><span id=\"u\">u</span></div></div>") },
	{ name: "SC-implicit-root the parent of the style element", html: "<!DOCTYPE html><html><head></head><body><div><style>@scope{p{color:green}}</style><p id=\"t\">t</p></div><p id=\"u\">u</p></body></html>" },
	{ name: "SC-implicit-root in head matches nothing in body", html: page("@scope{p{color:red}}p{color:green}", T) },
	{ name: "SC-nested-innermost", html: page("@scope (.outer){@scope (.mid){span{color:green}}}@scope (.inner){span{color:red}}", "<div class=\"outer\"><div class=\"inner\"><div class=\"mid\"><span id=\"t\">t</span></div></div></div>") },
	{ name: "SC-match-via-farther-root", html: page("@scope (.foo){span.q{color:green}}@scope (.foo){.bar span{color:red}}", "<div class=\"foo\"><div class=\"foo bar\"><span id=\"t\" class=\"q\">t</span></div></div>") },
	{ name: "SC-decls-zero bare declarations in @scope", html: page("@scope (#t){color:red}p{color:green}", T) },
	{ name: "SC-important-proximity", html: page("@scope (.a){span{color:red !important}}@scope (.b){span{color:green !important}}", NESTED) },
	{ name: "SC-layer-before-proximity unlayered beats layered scope", html: page("@layer a{@scope (.r){span{color:red}}}span{color:green}", "<div class=\"r\"><span id=\"t\">t</span></div>") },
	{ name: "SC-layer-before-proximity farther unlayered root", html: page("@layer l{@scope (.b){span{color:red}}}@scope (.a){span{color:green}}", NESTED) },
	{ name: "SC-layer-in-scope", html: page("@scope (.r){@layer a{span{color:green}}}@layer a{span{color:red}}", "<div class=\"r\"><span id=\"t\">t</span></div>") },
	{ name: "SC-inline-beats-scoped", html: page("@scope (.a){span{color:red}}", "<div class=\"a\"><span id=\"t\" style=\"color: green\">t</span></div>") },
	{ name: "SC-has-root", html: page("span{color:green}@scope (.a:has(.c)){span{color:red}}", "<div class=\"a\"><span id=\"t\">t</span></div>") },
	{ name: "SC-state-root", html: page("@scope (.a:hover){span{color:red}}span{color:green}", "<div class=\"a\"><span id=\"t\">t</span></div>") },
	{ name: "SC-nested-in-rule", html: page(".a{@scope (.b){span{color:green}}}span{color:red}", NESTED) },
	{ name: "SC-nested-in-rule prelude relative to &", html: page(".a{@scope (.b){span{color:red}}}span{color:green}", "<div class=\"b\"><span id=\"t\">t</span></div>") },
	{ name: "SC-import-scope-unsupported Chrome ignores @import scope()", html: page("@import url(a.css) scope((.s));.x{color:red}", "<div class=\"s\"><p id=\"t\" class=\"x\">t</p></div>"), files: { "a.css": ".x{color:green}" } }
];

const importance: Case[] = [
	{ name: "IM-bang-variants ! IMPORTANT", html: page("#t{color:red}p{color:green ! IMPORTANT}", T) },
	{ name: "IM-bang-variants a comment in !important", html: page("#t{color:red}p{color:green !/**/important}", T) },
	{ name: "IM-bang-variants an escape in !important", html: page("#t{color:red}p{color:green !imp\\ortant}", T) },
	{ name: "IM-bang-variants two bangs are invalid", html: page("p{color:green}p{color:red !important !important}", T) },
	{ name: "IM-bang-variants !ie is invalid", html: page("p{color:green}p{color:red !ie}", T) },
	{ name: "IM-anim-beats-inline a paused animation beats inline style", html: page("@keyframes k{from, to{color:green}}p{animation:k 10s paused}", "<p id=\"t\" style=\"color: red\">t</p>") },
	{ name: "IM-important-beats-anim", html: page("@keyframes k{from, to{color:red}}p{animation:k 10s paused}p{color:green !important}", T) },
	{ name: "IM-keyframe-important-ignored", html: page("@keyframes k{from, to{color:green;color:red !important}}p{animation:k 10s paused}", T) },
	{ name: "IM-preshint-below-author width attribute vs layered rule", html: page("@layer{img{width:100px}}", "<img id=\"t\" width=\"200\" height=\"10\" src=\"s.svg\">"), files: { "s.svg": "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'></svg>" } },
	{ name: "IM-preshint-uncovered color: inherit over a font color attribute", html: page("font{color:inherit}body{color:green}", "<font id=\"t\" color=\"red\">t</font>") },
	{ name: "IM-preshint-uncovered transparent over bgcolor", html: page("td{background-color:transparent}", "<table><tr><td id=\"t\" bgcolor=\"red\">t</td></tr></table>") },
	{ name: "IM-preshint-uncovered width: auto over a width attribute", html: page("img{width:auto}", "<img id=\"t\" width=\"200\" src=\"s.svg\">"), files: { "s.svg": "<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'></svg>" } },
	{ name: "IM-ua-important UA !important beats author !important", html: page("input{display:block !important}", "<input id=\"t\" type=\"hidden\"><p>u</p>") },
	{ name: "IM-style-attr-dup last valid wins in a style attribute", html: page("", "<p id=\"t\" style=\"color: green; color: bogus\">t</p>") },
	{ name: "IM-inline-vs-id inline beats an id", html: page("#t{color:red}", "<p id=\"t\" style=\"color: green\">t</p>") },
	{ name: "IM-important-vs-inline a rule's !important beats inline normal", html: page("p{color:green !important}", "<p id=\"t\" style=\"color: red\">t</p>") }
];

const declarations: Case[] = [
	{ name: "DV-invalid-later unknown function", html: page("p{color:green;color:frobnicate(1)}", T) },
	{ name: "DV-invalid-later unknown vendor value", html: page("p{width:100px;width:-moz-available}", T) },
	{ name: "DV-vendor-value-valid -webkit-fill-available wins", html: page("div{width:300px}div div{width:100px}div div{width:-webkit-fill-available}", "<div><div id=\"t\">t</div></div>") },
	{ name: "DV-iacvt-unset var() to a wrong type is unset", html: page("body{color:blue}p{--len:10px}p{color:green}p{color:var(--len)}", T) },
	{ name: "DV-var-fallback", html: page("p{color:red}p{color:var(--undefined, green)}", T) },
	{ name: "DV-var-fallback --x: initial is guaranteed-invalid", html: page("body{--x:red}p{--x:initial;color:var(--x, green)}", T) },
	{ name: "DV-custom-important", html: page("p{--c:green !important}p.c{--c:red}p{color:var(--c)}", T) },
	{ name: "DV-custom-case custom property names are case-sensitive", html: page("p{--Foo:green;--foo:red;color:var(--Foo)}", T) },
	{ name: "DV-name-case property names are case-insensitive", html: page("p{color:red}p{COLOR:green}", T) },
	{ name: "DV-name-escape an escaped property name", html: page("p{color:red}p{col\\6f r:green}", T) },
	{ name: "DV-value-case", html: page("p{color:red}p{color:GREEN}", T) },
	{ name: "DV-hacks red\\9", html: page("p{color:green}p{color:red\\9}", T) },
	{ name: "DV-hacks *color", html: page("p{color:green}p{*color:red}", T) },
	{ name: "DV-hacks _color", html: page("p{color:green}p{_color:red}", T) },
	{ name: "DV-registered-iacvt an unregistered value falls to the initial value", html: page("@property --c{syntax:'<color>';inherits:false;initial-value:green}p{--c:red}p{--c:10px}p{color:var(--c)}", T) },
	{ name: "DV-registered-noninherit", html: page("@property --c{syntax:'<color>';inherits:false;initial-value:green}div{--c:red}p{color:var(--c)}", "<div>" + T + "</div>") },
	{ name: "DV-property-last-wins", html: page("@property --c{syntax:'<color>';inherits:false;initial-value:red}@property --c{syntax:'<color>';inherits:false;initial-value:green}p{color:var(--c)}", T) },
	{ name: "DV-keyframes-names are case-sensitive", html: page("@keyframes K{from, to{color:red}}@keyframes k{from, to{color:green}}p{animation:k 10s paused}", T) },
	{ name: "DV-empty-custom-property", html: page("p{--e:;color:var(--e, green)}", T) },
	{ name: "DV-var-in-shorthand pending substitution", html: page("p{margin:var(--m);margin-left:5px;--m:7px}", T) }
];

const shorthands: Case[] = [
	{ name: "SL-reset-only font resets font-kerning", html: page("p{font-kerning:none}p{font:16px serif}p.c{font-style:normal;font-variant:normal;font-weight:normal;font-stretch:normal;font-size:16px;line-height:normal;font-family:serif}", T) },
	{ name: "SL-border-image border resets border-image", html: page("p{border-image:linear-gradient(red, red) 1}p{border:2px solid green}", T) },
	{ name: "SL-font-line-height", html: page("p{line-height:3}p{font:16px serif}", T) },
	{ name: "SL-background-position-x", html: page("p{background-position-x:10px}p{background:green}", T) },
	{ name: "SL-overflow", html: page("p{overflow-x:hidden}p{overflow:visible}", T) },
	{ name: "SL-important-shorthand", html: page("p{margin:0 !important}p#t{margin-left:5px}", T) },
	{ name: "SL-white-space is a shorthand", html: page("p{text-wrap-mode:nowrap}p{white-space:normal}", T) },
	{ name: "SL-white-space-collapse after white-space", html: page("p{white-space:pre}p{white-space-collapse:collapse}", T) },
	{ name: "SL-text-wrap is a shorthand", html: page("p{text-wrap-style:balance}p{text-wrap:nowrap}", T) },
	{ name: "SL-animation-reset-only", html: page("p{animation-timeline:scroll()}p{animation:none}", T) },
	{ name: "SL-reset-table place-items", html: page("p{display:grid;align-items:end}p{place-items:center}", T) },
	{ name: "SL-reset-table grid-area", html: page("p{grid-row-start:3}p{grid-area:auto}", T) },
	{ name: "SL-reset-table transition", html: page("p{transition-duration:5s}p{transition:color}", T) },
	{ name: "SL-reset-table text-decoration", html: page("p{text-decoration-color:red}p{text-decoration:underline}", T) },
	{ name: "SL-reset-table inset-inline", html: page("p{position:relative;left:5px}p{inset-inline:2px}", T) },
	{ name: "SL-reset-table inset", html: page("p{position:relative;inset-inline-start:5px}p{inset:1px}", T) },
	{ name: "SL-reset-table border-block-start", html: page("p{border-top-width:9px}p{border-block-start:1px solid}", T) },
	{ name: "SL-reset-table border-top does not reset border-image-width", html: page("p{border-image-width:5px}p{border-top:1px solid}", T) },
	{ name: "SL-reset-table columns", html: page("p{column-count:3}p{columns:10em}", T) },
	{ name: "SL-reset-table flex", html: page("p{flex-basis:50px}p{flex:1}", "<div style=\"display: flex\">" + T + "</div>") },
	{ name: "SL-reset-table gap", html: page("p{display:grid;row-gap:9px}p{gap:1px 2px}", T) },
	{ name: "SL-reset-table mask", html: page("p{mask-image:linear-gradient(red, red)}p{mask:none}", T) },
	{ name: "SL-reset-table -webkit-mask", html: page("p{mask-image:linear-gradient(red, red)}p{-webkit-mask:none}", T) },
	{ name: "SL-reset-table animation", html: page("p{animation-name:foo}p{animation:1s}", T) },
	{ name: "SL-reset-table outline does not reset outline-offset", html: page("p{outline-offset:9px}p{outline:1px solid}", T) },
	{ name: "SL-reset-table list-style", html: page("p{list-style-image:linear-gradient(red, red)}p{list-style:square}", T) },
	{ name: "SL-reset-table text-emphasis", html: page("p{text-emphasis-color:red}p{text-emphasis:dot}", T) },
	{ name: "SL-reset-table container", html: page("p{container-type:inline-size}p{container:foo}", T) },
	{ name: "SL-reset-table background-clip", html: page("p{background-clip:content-box}p{background:red}", T) },
	{ name: "SL-reset-table all resets zoom", html: page("p{zoom:2}p{all:initial}", T) },
	{ name: "SL-inset", html: page("p{position:relative;top:1px}p{inset:2px}", T) },
	{ name: "SL-gap-alias grid-gap is a shorthand of gap", html: page("div{display:grid;row-gap:5px}div{grid-gap:1px}", "<div id=\"t\">t</div>") },
	{ name: "SL-name-alias -webkit-transform is transform", html: page("p{transform:rotate(45deg);-webkit-transform:none}", T) },
	{ name: "SL-name-alias specificity across the alias", html: page("#t{transform:rotate(45deg)}p{-webkit-transform:none}", T) },
	{ name: "SL-name-alias word-wrap is overflow-wrap", html: page("p{overflow-wrap:anywhere}p{word-wrap:normal}", T) },
	{ name: "SL-name-alias -webkit-mask-image", html: page("p{mask-image:none}p{-webkit-mask-image:linear-gradient(red, red)}", T) },
	{ name: "SL-surrogates writing-mode specificity across names", html: page("#t{writing-mode:vertical-rl}p{-webkit-writing-mode:horizontal-tb}", T) },
	{ name: "SL-surrogates writing-mode order across names", html: page("p{writing-mode:vertical-rl;-webkit-writing-mode:horizontal-tb}", T) },
	{ name: "SL-legacy-value-mapping -webkit-border-radius", html: page("p{-webkit-border-radius:10px 20px}", T) },
	{ name: "SL-legacy-value-mapping page-break-after", html: page("p{page-break-after:always}", T) },
	{ name: "SL-not-alias -webkit-text-fill-color is not color", html: page("p{-webkit-text-fill-color:green;color:red}", T) },
	{ name: "SL-logical-order physical after logical", html: page("p{margin-inline-start:1px;margin-left:2px}", T) },
	{ name: "SL-logical-order logical after physical", html: page("p{margin-left:2px;margin-inline-start:1px}", T) },
	{ name: "SL-logical-rtl", html: page("p{margin-left:2px}p{margin-inline-start:1px}", "<p id=\"t\" dir=\"rtl\">t</p>") },
	{ name: "SL-logical-specificity", html: page("#t{margin-left:2px}p{margin-inline-start:1px}", T) },
	{ name: "SL-logical-vertical", html: page("p{writing-mode:vertical-rl;margin-right:2px}p{margin-block-start:1px}", T) },
	{ name: "SL-logical-important", html: page("p{margin-left:2px !important}p{margin-inline-start:1px}", T) },
	{ name: "SL-computed-fixups overflow", html: page("p{overflow-x:hidden;overflow-y:visible}", T) },
	{ name: "SL-computed-fixups line-clamp", html: page("p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}", T) },
	{ name: "SL-computed-fixups monospace font size", html: page("p{font-family:monospace}", T) },
	{ name: "SL-scale-separate scale is not transform", html: page(".menu{transform:translateX(-50%);scale:.8}.menu.open{scale:1}", "<p id=\"t\" class=\"menu open\">t</p>") },
	{ name: "SL-backdrop-filter prefixed is not an alias", html: page("p{backdrop-filter:blur(2px)}p{-webkit-backdrop-filter:none}", T) }
];

const atRules: Case[] = [
	{ name: "AT-starting-style never beats ordinary rules", html: page("p{color:green}@starting-style{p{color:red}}", T) },
	{ name: "AT-starting-style nested", html: page("p{color:green;@starting-style{color:red}}", T) },
	{ name: "AT-starting-style higher specificity", html: page("@starting-style{#t{color:red}}p{color:green}", T) },
	{ name: "AT-supports-selector true", html: page("p{color:red}@supports selector(:has(a)){p{color:green}}", T) },
	{ name: "AT-supports-selector false", html: page("p{color:green}@supports selector(:bogus){p{color:red}}", T) },
	{ name: "AT-supports-unknown not of an unknown function is true", html: page("p{color:red}@supports not frob(1){p{color:green}}", T) },
	{ name: "AT-supports-unknown an unknown function is false", html: page("p{color:green}@supports frob(1){p{color:red}}", T) },
	{ name: "AT-supports-at-rule", html: page("p{color:red}@supports at-rule(@scope){p{color:green}}", T) },
	{ name: "AT-media-viewport", html: page("p{color:red}@media (min-width: 600px){p{color:green}}", T) },
	{ name: "AT-media-unknown feature is false", html: page("p{color:green}@media (bogus-feature){p{color:red}}", T) },
	{ name: "AT-media-unknown in a list is true", html: page("p{color:red}@media (bogus-feature), all{p{color:green}}", T) },
	{ name: "AT-media-unknown not unknown is false", html: page("p{color:green}@media not (bogus: 1){p{color:red}}", T) },
	{ name: "AT-media-not-all-and", html: page("p{color:red}@media not all and (max-width: 1px){p{color:green}}", T) },
	{ name: "AT-container", html: page(".c{container-type:inline-size;width:300px}p{color:red}@container (min-width: 200px){p{color:green}}", "<div class=\"c\">" + T + "</div>") },
	{ name: "AT-container false", html: page(".c{container-type:inline-size;width:100px}p{color:green}@container (min-width: 200px){p{color:red}}", "<div class=\"c\">" + T + "</div>") },
	{ name: "AT-container-style compares a custom property with its spaces", html: page(".c{--x:a   b}p{color:green}@container style(--x: a b){p{color:red}}", "<div class=\"c\">" + T + "</div>") },
	{ name: "AT-container-style compares the query with its spaces", html: page(".c{--x:a b}p{color:green}@container style(--x: a   b){p{color:red}}", "<div class=\"c\">" + T + "</div>") },
	{ name: "AT-container-style compares a style attribute with its spaces", html: page("p{color:green}@container style(--x: a b){p{color:red}}", "<div style=\"--x:a   b\">" + T + "</div>") },
	{ name: "AT-container-style keeps an escaped space at the end of a value", html: page(".k{--x:a\\ }p{color:red}@container style(--x: a\\ ){p{color:green}}", "<div class=\"k\">" + T + "</div>") },
	{ name: "AT-media-nested", html: page("p{color:red;@media all{color:green}}", T) },
	{ name: "AT-unknown-at-rule is dropped with its block", html: page("p{color:green}@frobnicate{p{color:red}}", T) },
	{ name: "AT-position-try is kept", html: page(".a{anchor-name:--a;width:50px;height:50px}#t{position:absolute;position-anchor:--a;top:anchor(bottom);position-try:--f;left:0;width:50px;height:50px;margin-left:0}@position-try --f{top:7px;margin-left:3px}", "<div class=\"a\"></div><div id=\"t\">t</div>") }
];

const stylesheets: Case[] = [
	{ name: "SS-link-disabled", html: "<!DOCTYPE html><html><head><link rel=\"stylesheet\" disabled href=\"a.css\"><style>p{color:green}</style></head><body>" + T + "</body></html>", files: { "a.css": "p{color:red}" } },
	{ name: "SS-sheet-disabled-by-js", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><style id=\"s2\">p{color:red}</style></head><body>" + T + "<script>document.getElementById(\"s2\").sheet.disabled = true</script></body></html>" },
	{ name: "SS-alternate an alternate stylesheet does not apply", html: "<!DOCTYPE html><html><head><link rel=\"alternate stylesheet\" title=\"alt\" href=\"a.css\"><style>p{color:green}</style></head><body>" + T + "</body></html>", files: { "a.css": "p{color:red}" } },
	{ name: "SS-title-sets the second titled style is disabled", html: "<!DOCTYPE html><html><head><style title=\"a\">p{color:green}</style><style title=\"b\">p{color:red}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-sheet-disabled-in-body keeps the place of its style", html: "<!DOCTYPE html><html><head><style>p{color:red}p:nth-child(2){color:green}</style></head><body><style id=\"s2\">p{color:red!important}</style>" + T + "<script>document.getElementById(\"s2\").sheet.disabled = true</script></body></html>" },
	{ name: "SS-link-sheet-disabled-by-js", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><link id=\"l\" rel=\"stylesheet\" href=\"a.css\"></head><body>" + T + "<script>document.getElementById(\"l\").sheet.disabled = true</script></body></html>", files: { "a.css": "p{color:red}" } },
	{ name: "SS-import-after-dropped-rules an unknown at-rule and an invalid selector leave an import at the top", html: page("@-ms-viewport{width:device-width}::-moz-selection{color:red}@import url(a.css);", T), files: { "a.css": "p{color:green}" } },
	{ name: "SS-namespace-after-ignored-import an import after a namespace counts for nothing", html: page("@namespace h url(http://www.w3.org/1999/xhtml);@import url(a.css);@namespace x url(http://www.w3.org/1999/xhtml);p{color:red}x|p{color:green}", T), files: { "a.css": "p{color:blue}" } },
	{ name: "SS-namespace-without-name a prefix declared without a namespace is dropped with its rules", html: page("@namespace x;p{color:green}x|p, .c{color:red}", T) },
	{ name: "SS-default-style-meta the Default-Style meta names the preferred set", html: "<!DOCTYPE html><html><head><meta http-equiv=\"Default-Style\" content=\"b\"><style title=\"a\">p{color:red}</style><style title=\"b\">p{color:green}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-title-sets a disabled preferred sheet activates no other set", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><style id=\"s\" title=\"a\">p{color:blue}</style><style title=\"b\">p{color:red}</style></head><body>" + T + "<script>document.getElementById(\"s\").sheet.disabled = true</script></body></html>" },
	{ name: "SS-alternate-of-preferred-set an alternate titled as the preferred set applies", html: "<!DOCTYPE html><html><head><style title=\"a\">p{color:green}</style><link rel=\"alternate stylesheet\" title=\"a\" href=\"a.css\"></head><body>" + T + "</body></html>", files: { "a.css": "p{background-color:yellow}" } },
	{ name: "SS-disabled-style-sibling a disabled style keeps its place and id", html: "<!DOCTYPE html><html><head></head><body><style id=\"d\">p{color:red}</style>" + T + "<style>style#d + p{color:green}</style><script>document.getElementById(\"d\").sheet.disabled = true</script></body></html>" },
	{ name: "SS-disabled-link-selector a disabled link keeps its id", html: "<!DOCTYPE html><html><head><link id=\"off\" rel=\"stylesheet\" href=\"a.css\"><style>html:has(#off) p{color:green}</style></head><body>" + T + "<script>document.getElementById(\"off\").sheet.disabled = true</script></body></html>", files: { "a.css": "p{color:red}" } },
	{ name: "SS-adopted-disabled a disabled adopted sheet does not apply", html: "<!DOCTYPE html><html><head><style>p{color:green}</style></head><body>" + T + "<script>const s = new CSSStyleSheet(); s.replaceSync(\"p{color:red}\"); s.disabled = true; document.adoptedStyleSheets = [s]</script></body></html>" },
	{ name: "SS-media-attr a print style is kept but not applied", html: "<!DOCTYPE html><html><head><style media=\"print\">p{color:red}</style><style>p{color:green}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-type-attr text/less is not CSS", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><style type=\"text/less\">p{color:red}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-type-attr text/css with a parameter is not CSS", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><style type=\"text/css; charset=utf-8\">p{color:red}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-svg-style an SVG style element is a document sheet", html: "<!DOCTYPE html><html><head><style>p{color:red}</style></head><body><svg><style>p{color:green}</style></svg>" + T + "</body></html>" },
	{ name: "SS-template-style is inert", html: "<!DOCTYPE html><html><head><style>p{color:green}</style></head><body><template><style>p{color:red}</style></template>" + T + "</body></html>" },
	{ name: "SS-body-style-order a body style comes after head styles", html: "<!DOCTYPE html><html><head><style>p{color:red}</style></head><body>" + T + "<style>p{color:green}</style></body></html>" },
	{ name: "SS-import-position imported rules come at the import's position", html: page("@import url(a.css);p{color:green}", T), files: { "a.css": "p{color:red}" } },
	{ name: "SS-import-after-comments a kept comment and <!-- leave an import at the top", html: page("/*! c */<!--@import url(a.css);-->", T), files: { "a.css": "p{color:green}" } },
	{ name: "SS-namespace-after-comments a kept comment and <!-- leave a namespace at the top", html: page("/*! c */<!--@namespace h url(http://www.w3.org/1999/xhtml);-->p{color:red}h|p{color:green}", T) },
	{ name: "SS-repeat-link the second occurrence is later", html: "<!DOCTYPE html><html><head><link rel=\"stylesheet\" href=\"a.css\"><style>p{color:red}</style><link rel=\"stylesheet\" href=\"a.css\"></head><body>" + T + "</body></html>", files: { "a.css": "p{color:green}" } },
	{ name: "SS-repeat-import-layer layer order from the first occurrence", html: page("@import url(a.css);@import url(b.css);@import url(a.css);", T), files: { "a.css": "@layer a{p{color:red}}", "b.css": "@layer b{p{color:green}}" } },
	{ name: "SS-insertrule a rule inserted by script", html: "<!DOCTYPE html><html><head><style id=\"s\">p{color:red}</style></head><body>" + T + "<script>document.getElementById(\"s\").sheet.insertRule(\"p{color:green}\", 1)</script></body></html>" },
	{ name: "SS-deleterule a rule deleted by script", html: "<!DOCTYPE html><html><head><style id=\"s\">p{color:green}p{color:red}</style></head><body>" + T + "<script>document.getElementById(\"s\").sheet.deleteRule(1)</script></body></html>" },
	{ name: "SS-adopted a document adopted sheet comes last", html: "<!DOCTYPE html><html><head><style>p{color:red}</style></head><body>" + T + "<script>const s = new CSSStyleSheet(); s.replaceSync(\"p{color:green}\"); document.adoptedStyleSheets = [s]; document.head.appendChild(document.createElement(\"style\")).textContent = \"p{color:red}\"</script></body></html>" },
	{ name: "SS-namespace-per-sheet an imported default namespace stays in its sheet", html: page("@import url(a.css);p{color:green}", T), files: { "a.css": "@namespace url(http://www.w3.org/2000/svg);p{color:red}" }, known: "an inlined @import brings its @namespace into the importing sheet, where it is either invalid or applies to the importer's own selectors" },
	{ name: "SS-namespace-after-import the importer's namespace stays valid after its import", html: page("@import url(a.css);@namespace h url(http://www.w3.org/1999/xhtml);p{color:red}h|p{color:green}", T), files: { "a.css": "p{background:yellow}" }, known: "an inlined @import puts the imported rules before the importer's @namespace, which the browser then ignores" },
	{ name: "SS-default-ns-other-sheet", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><style>@namespace url(http://www.w3.org/2000/svg);.c{color:red}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-default-ns-is :is(.c) is namespace-restricted", html: "<!DOCTYPE html><html><head><style>p{color:green}</style><style>@namespace url(http://www.w3.org/2000/svg);:is(.c){color:red}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-default-ns-any-ns *|*:is(.c) matches HTML", html: "<!DOCTYPE html><html><head><style>p{color:red}</style><style>@namespace url(http://www.w3.org/2000/svg);*|*:is(.c){color:green}</style></head><body>" + T + "</body></html>" },
	{ name: "SS-default-ns-not :not(.c .a) restricts .c to the default namespace", html: page("@namespace url(http://www.w3.org/1999/xhtml);*|text{color:red}*|g *|*:not(.c .a){color:green}", "<svg><g class=\"c\"><text id=\"t\" class=\"a\" y=\"1em\">t</text></g></svg>") },
	{ name: "SS-csstext-loss a var() shorthand next to a longhand", html: "<!DOCTYPE html><html><head><style id=\"s\">p{color:red}</style></head><body>" + T + "<script>document.getElementById(\"s\").sheet.insertRule(\"p{margin:var(--m);margin-left:5px;--m:7px}\", 1)</script></body></html>" },
	{ name: "SS-csstext-edited a rule changed through the CSSOM after it was inserted", html: "<!DOCTYPE html><html><head><style id=\"s\">p{color:red}</style></head><body>" + T + "<script>const s = document.getElementById(\"s\").sheet; s.insertRule(\"p{margin-left:5px}\", 1); s.cssRules[1].style.color = \"green\"</script></body></html>" },
	{ name: "SS-csstext-unclosed rules inserted with a block or a comment left open", html: "<!DOCTYPE html><html><head><style id=\"s\">p{color:red}</style></head><body>" + T + "<script>const s = document.getElementById(\"s\").sheet; s.insertRule(\"p{margin-left:5px\", 1); s.insertRule(\"p{padding-left:5px}/*\", 2); s.insertRule(\"p{color:green}\", 3)</script></body></html>" }
];

const QUIRKS = (css: string, body: string): string => "<html><head><style>" + css + "</style></head><body>" + body + "</body></html>";

const quirks: Case[] = [
	{ name: "QM-quirks-class-ci class selectors are case-insensitive in quirks mode", html: QUIRKS("p{color:red}.FOO{color:green}", "<p id=\"t\" class=\"foo\">t</p>") },
	{ name: "QM-unitless-length", html: QUIRKS("div{width:100px}div{width:200}", "<div id=\"t\">t</div>") },
	{ name: "QM-hashless-color", html: QUIRKS("p{color:red}p{color:008000}", T) },
	{ name: "QM-control no-quirks rejects the unitless length", html: page("div{width:100px}div{width:200}", "<div id=\"t\">t</div>") }
];

// the cases about hidden elements, whitespace and empty attributes run with every pass on, since
// the extension leaves the hidden-element removal and the HTML minifier off
const domChanges: Case[] = [
	{ name: "DM-structural-removed :nth-child after a hidden sibling", html: page("li:nth-child(2){color:green}li{color:red}", "<ul><li hidden></li><li id=\"t\">x</li></ul>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed :first-child after a hidden sibling", html: page("li:first-child{color:red}li{color:green}", "<ul><li hidden></li><li id=\"t\">x</li></ul>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed :only-child with a hidden sibling", html: page("li:only-child{color:red}li{color:green}", "<ul><li hidden></li><li id=\"t\">x</li></ul>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed + after a hidden sibling", html: page("li + li{color:green}li{color:red}", "<ul><li hidden></li><li id=\"t\">x</li></ul>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed :has() of a hidden child", html: page("div:has(> .h){color:green}div{color:red}", "<div id=\"t\"><span class=\"h\" hidden></span>x</div>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed :empty with a hidden child", html: page("div:empty{color:red}div{color:green}", "<div id=\"t\"><span hidden></span></div>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed script + p", html: page("script + p{color:green}p{color:red}", "<script></script>" + T) },
	{ name: "DM-structural-removed p:has(+ script)", html: page("p:has(+ script){color:green}p{color:red}", T + "<script></script>") },
	{ name: "DM-structural-removed body > :last-child before a script", html: page("body > :last-child{color:green}p{color:red}", T + "<script></script>") },
	{ name: "DM-structural-removed :nth-child counting a script", html: page("p:nth-child(2){color:green}p{color:red}", "<script></script>" + T) },
	{ name: "DM-structural-removed :nth-last-child counting a hidden element", html: page("p:nth-last-child(2){color:green}p{color:red}", T + "<p hidden></p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed :last-of-type with a hidden later sibling", html: page("p:last-of-type{color:red}p{color:green}", T + "<p hidden></p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed template counted by :nth-child", html: page("p:nth-child(2){color:green}p{color:red}", "<template></template>" + T) },
	{ name: "DM-structural-removed noscript counted by :nth-child", html: page("p:nth-child(2){color:green}p{color:red}", "<noscript></noscript>" + T) },
	{ name: "DM-structural-removed a zero-size invisible sibling", html: page("p + p{color:green}p{color:red}", "<p style=\"visibility: hidden; height: 0; width: 0; margin: 0; padding: 0\"></p>" + T), options: ALL_PASSES_OPTIONS },
	{ name: "DM-structural-removed an opacity 0 sibling with a box", html: page("p + p{color:green}p{color:red}", "<p style=\"opacity: 0\">u</p>" + T), options: ALL_PASSES_OPTIONS },
	{ name: "DM-whitespace-empty whitespace is not :empty in Chrome", html: page("p{color:green}p:empty{color:red}", "<p id=\"t\"> </p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-whitespace-empty a comment is :empty", html: page("p{color:red}p:empty{color:green}", "<p id=\"t\"><!-- c --></p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-whitespace-pre whitespace in pre", html: page("pre{color:green}", "<pre id=\"t\">\n a  b\n</pre>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-whitespace-break-spaces", html: page("p{white-space:break-spaces}", "<p id=\"t\">a   b   </p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-whitespace-pre-wrap-inline", html: page("span{white-space:pre-wrap}", "<p>a <span id=\"t\">  b  </span> c</p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-empty-attribute [class] on an empty class", html: page("p{color:red}p[class]{color:green}", "<p id=\"t\" class=\"\">t</p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-empty-attribute [hidden] on an empty hidden", html: page("p{color:red}p[hidden]{color:green;display:block}", "<p id=\"t\" hidden=\"\">t</p>"), options: ALL_PASSES_OPTIONS },
	{ name: "DM-url-attributes [src$=.png] after embedding", html: page("img{outline:2px solid red}img[src$=\".svg\"]{outline:2px solid green}", "<img id=\"t\" src=\"s.svg\">"), files: { "s.svg": "<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'></svg>" }, known: "the embedded data: URI no longer ends in .svg; a URL attribute selector cannot survive embedding" },
	{ name: "DM-url-attributes a[href^=/] after saving", html: page("a{color:red}a[href^=\"/\"]{color:green}", "<a id=\"t\" href=\"/x\">t</a>"), known: "the capture makes every URL absolute so that links keep working, and an attribute selector on the relative form stops matching" },
	{ name: "DM-lang meta content-language", html: page("p{color:red}p:lang(de){color:green}", T, "<meta http-equiv=\"content-language\" content=\"de\">") },
	{ name: "DM-lang empty lang blocks inheritance", html: page("p:lang(en){color:red}p{color:green}", "<div lang=\"en\"><div lang=\"\">" + T + "</div></div>") },
	{ name: "DM-dir :dir(rtl) inherited", html: page("p{color:red}p:dir(rtl){color:green}", "<div dir=\"rtl\">" + T + "</div>") },
	{ name: "DM-dir dir=auto from content", html: page("p{color:red}p:dir(rtl){color:green}", "<p id=\"t\" dir=\"auto\">שלום</p>") },
	{ name: "DM-defined an undefined custom element", html: page("x-foo{color:green}x-foo:not(:defined){color:red}", "<x-foo id=\"t\">t</x-foo>"), known: "the capture rewrites :defined as always true, since no custom element can be defined in a saved page without scripts (SingleFile#1206); an element that was undefined when saved changes with it" },
	{ name: "DM-checked follows the property", html: page("input{outline:2px solid red}input:checked{outline:2px solid green}", "<input id=\"t\" type=\"checkbox\"><script>document.getElementById(\"t\").checked = true</script>") },
	{ name: "DM-value-property an input value set by script", html: page("input{color:red}input:placeholder-shown{color:green}", "<input id=\"t\" placeholder=\"p\" value=\"v\"><script>document.getElementById(\"t\").value = \"\"</script>") },
	// the one image removeAlternativeImages keeps is the largest candidate, which the 1x screen of the harness did not display, written so that the browser sizes it as it sized the displayed one
	{ name: "DM-kept-image the 2x candidate kept for a 1x screen", html: page("img{display:block}", "<img id=\"t\" src=\"a.svg\" srcset=\"b.svg 2x\">"), files: { "a.svg": svg(40, 20), "b.svg": svg(80, 40) } },
	{ name: "DM-kept-image the largest width candidate keeps its sizes", html: page("img{display:block}", "<img id=\"t\" srcset=\"a.svg 400w, b.svg 800w\" sizes=\"100px\">"), files: { "a.svg": svg(400, 200), "b.svg": svg(800, 400) } },
	{ name: "DM-kept-image the source of a picture sizes the img", html: page("img{display:block}", "<picture><source srcset=\"b.svg 2x\" width=\"60\" height=\"30\"><img id=\"t\" src=\"a.svg\"></picture>"), files: { "a.svg": svg(40, 20), "b.svg": svg(80, 40) } }
];

// an SVG image of the given pixel size
function svg(width: number, height: number): string {
	return "<svg xmlns='http://www.w3.org/2000/svg' width='" + width + "' height='" + height + "'><rect width='" + width + "' height='" + height + "' fill='green'/></svg>";
}

await runCases([...specificity, ...validity, ...pseudoElements, ...shadow, ...nesting, ...layers, ...keywords, ...scope, ...importance, ...declarations, ...shorthands, ...atRules, ...stylesheets, ...quirks, ...domChanges]);

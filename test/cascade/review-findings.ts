// Model-output: Claude Fable 5.1
// Model-output: Claude Opus 5.5
// The cascade findings of the September 2026 review in ../SingleFile/ai-code-reviews/astra/, each
// as the page it was demonstrated on and as the variants its regression-coverage note asks for:
// F01 scope specificity and proximity, F02 layer order, F03 revert-layer, F04 invalid declarations
// with valid fallbacks, F05 the qualifiers of an inlined @import, and F21 the empty attributes the
// HTML minifier removed. No case says which color is right: the browser that loads the page says,
// and the saved page has to agree with it.
import { runCases, page, withAllPasses } from "./common.ts";
import { DEFAULT_OPTIONS, ALL_PASSES_OPTIONS } from "./harness.ts";
import type { Case } from "./common.ts";

const NESTED = "<div class=\"outer\"><div class=\"mid\"><div class=\"inner\"><p>t</p></div></div></div>";

// the findings still open, each listed in ai-code-reviews/global-todo.md

const scope: Case[] = [
	{ name: "F01 scoped (0,0,1) loses to unscoped (0,1,0)", html: page(".x{color:blue}@scope(body){p{color:red}}", "<p class=\"x\">t</p>") },
	{ name: "F01 scoped (0,0,1) loses to unscoped (0,1,0) written before it", html: page("@scope(body){p{color:red}}.x{color:blue}", "<p class=\"x\">t</p>") },
	{ name: "F01 closer scope beats later outer scope", html: page("@scope(.inner){p{color:blue}}@scope(.outer){p{color:red}}", NESTED) },
	{ name: "F01 closer scope beats earlier outer scope", html: page("@scope(.outer){p{color:red}}@scope(.inner){p{color:blue}}", NESTED) },
	{ name: "F01 specificity beats proximity", html: page("@scope(.inner){p{color:blue}}@scope(.outer){.mid p{color:red}}", NESTED) },
	{ name: "F01 proximity breaks a tie between equal specificities", html: page("@scope(.outer){.mid p{color:red}}@scope(.inner){.inner p{color:blue}}", NESTED) },
	{ name: "F01 explicit :scope counts as a pseudo-class", html: page("@scope(.inner){:scope p{color:red}}.outer p{color:blue}", NESTED) },
	{ name: "F01 explicit :scope loses to two classes", html: page("@scope(.inner){:scope p{color:red}}.outer .mid p{color:blue}", NESTED) },
	{ name: "F01 & in a scope counts as nothing", html: page("@scope(.inner){& p{color:red}}.outer p{color:blue}", NESTED) },
	{ name: "F01 & in a scope ties with a bare type selector", html: page("@scope(.inner){& p{color:red}}p{color:blue}", NESTED) },
	{ name: "F01 !important in the outer scope beats the closer scope", html: page("@scope(.inner){p{color:blue}}@scope(.outer){p{color:red !important}}", NESTED) },
	{ name: "F01 !important in the closer scope beats !important in the outer scope", html: page("@scope(.outer){p{color:red !important}}@scope(.inner){p{color:blue !important}}", NESTED) },
	{ name: "F01 scoped tie beats unscoped rule written after it", html: page("@scope(.inner){p{color:red}}p{color:blue}", NESTED) },
	{ name: "F01 scope limit excludes the subtree", html: page("@scope(.outer) to (.inner){p{color:red}}p{color:blue}", NESTED + "<div class=\"outer\"><p>u</p></div>") },
	{ name: "F01 scope limit is the subject itself", html: page("@scope(.outer) to (p){p{color:red}}p{color:blue}", NESTED) },
	{ name: "F01 scoped selector starting with a combinator", html: page("@scope(.mid){> .inner p{color:red}}.outer p{color:blue}", NESTED) },
	{ name: "F01 implicit scope from a style element in the body", html: "<!DOCTYPE html><html><head><style>.outer p{color:blue}</style></head><body><div class=\"outer\"><div class=\"mid\"><style>@scope{p{color:red}}</style><div class=\"inner\"><p>t</p></div></div><p>u</p></div></body></html>" },
	{ name: "F01 nested scopes measure from the innermost root", html: page("@scope(.outer){@scope(.inner){p{color:red}}}@scope(.mid){p{color:blue}}", NESTED) },
	{ name: "F01 scope root with a state pseudo-class", html: page("@scope(.inner:hover){p{color:red}}@scope(.outer){p{color:blue}}", NESTED) },
	{ name: "F01 scope inside a layer loses to unlayered", html: page("@layer a{@scope(.inner){p{color:red}}}p{color:blue}", NESTED) },
	{ name: "F01 layer inside a scope loses to unlayered scope", html: page("@scope(.inner){@layer a{.inner p{color:red}}}@scope(.outer){p{color:blue}}", NESTED) }
];

const layers: Case[] = [
	{ name: "F02 a layer's own rules beat its nested layer", html: page("@layer a{@layer b{p{color:blue}}p{color:red}}", "<p>t</p>") },
	{ name: "F02 a layer's own rules beat its nested layer declared after them", html: page("@layer a{p{color:red}@layer b{p{color:blue}}}", "<p>t</p>") },
	{ name: "F02 a layer's own rules lose to its nested layer for !important", html: page("@layer a{@layer b{p{color:blue !important}}p{color:red !important}}", "<p>t</p>") },
	{ name: "F02 two anonymous layers are distinct", html: page("@layer{.x p{color:blue}}@layer{p{color:red}}", "<div class=\"x\"><p>t</p></div>") },
	{ name: "F02 two anonymous layers are distinct with !important", html: page("@layer{p{color:blue !important}}@layer{.x p{color:red !important}}", "<div class=\"x\"><p>t</p></div>") },
	{ name: "F02 layer statement inside a false media query sets no order", html: page("@media not all{@layer b, a;}@layer a{p{color:red}}@layer b{p{color:blue}}", "<p>t</p>") },
	{ name: "F02 layer statement inside a true media query sets the order", html: page("@media all{@layer b, a;}@layer a{p{color:red}}@layer b{p{color:blue}}", "<p>t</p>") },
	{ name: "F02 layer statement inside a false supports sets no order", html: page("@supports (display: bogus){@layer b, a;}@layer a{p{color:red}}@layer b{p{color:blue}}", "<p>t</p>") },
	{ name: "F02 dotted name is the nested layer", html: page("@layer a.b{p{color:blue}}@layer a{@layer b{p{color:red}}}", "<p>t</p>") },
	{ name: "F02 dotted name keeps its place under its parent", html: page("@layer a{p{color:lime}}@layer c{p{color:blue}}@layer a.d{p{color:red}}", "<p>t</p>") },
	{ name: "F02 nested layer declared later still under earlier parent", html: page("@layer a;@layer c{p{color:blue}}@layer a{@layer d{p{color:red}}}", "<p>t</p>") },
	{ name: "F02 named layers with !important invert", html: page("@layer a{p{color:red !important}}@layer b{p{color:blue !important}}", "<p>t</p>") },
	{ name: "F02 layered !important beats unlayered !important", html: page("@layer a{p{color:red !important}}p{color:blue !important}", "<p>t</p>") },
	{ name: "F02 layered !important beats unlayered normal", html: page("@layer a{p{color:red !important}}.x p{color:blue}", "<div class=\"x\"><p>t</p></div>") },
	{ name: "F02 unlayered normal beats layered normal of higher specificity", html: page("@layer a{#i p{color:red}}p{color:blue}", "<div id=\"i\"><p>t</p></div>") },
	{ name: "F02 layer order across two style elements", html: "<!DOCTYPE html><html><head><style>@layer b{p{color:blue}}</style><style>@layer a, b; @layer a{p{color:red}}</style></head><body><p>t</p></body></html>" },
	{ name: "F02 layer first declared in a second style element", html: "<!DOCTYPE html><html><head><style>@layer a{p{color:red}}</style><style>@layer b{p{color:blue}}@layer a{p{color:lime}}</style></head><body><p>t</p></body></html>" },
	{ name: "F02 anonymous layer inside a named layer", html: page("@layer a{@layer{p{color:blue}}@layer{p{color:red}}}", "<p>t</p>") },
	{ name: "F02 named sublayers of two anonymous parents are distinct", html: page("@layer{@layer x{.x p{color:blue}}}@layer{@layer x{p{color:red}}}", "<div class=\"x\"><p>t</p></div>") },
	{ name: "F02 empty layer block keeps its place in the order", html: page("@layer a{.unused{color:lime}}@layer b{p{color:blue}}@layer a{p{color:red}}", "<p>t</p>") },
	{ name: "F02 layer declared inside a style rule's nested at-rule", html: page("@media screen{@layer a{p{color:red}}}@layer b{p{color:blue}}@layer a{p{color:lime}}", "<p>t</p>") },
	{ name: "F02 inline style beats every layer", html: page("@layer a{p{color:red !important}}", "<p style=\"color: blue\">t</p>") },
	{ name: "F02 inline !important beats layered !important", html: page("@layer a{p{color:red !important}}", "<p style=\"color: blue !important\">t</p>") }
];

const revertLayer: Case[] = [
	{ name: "F03 revert-layer rolls back to the layer below", html: page("@layer a{p{color:red}}@layer b{p{color:revert-layer}}", "<p>t</p>") },
	{ name: "F03 revert-layer in the first layer rolls back to the user agent", html: page("@layer a{p{color:revert-layer}}@layer b{.unused{color:red}}", "<p>t</p>") },
	{ name: "F03 revert-layer in a nested layer rolls back to the sibling before it", html: page("@layer a{@layer x{p{color:red}}@layer y{p{color:revert-layer}}}", "<p>t</p>") },
	{ name: "F03 revert-layer in a parent's own rules rolls back to its nested layer", html: page("@layer a{@layer x{p{color:red}}p{color:revert-layer}}", "<p>t</p>") },
	{ name: "F03 revert-layer !important rolls back", html: page("@layer a{p{color:red}}@layer b{p{color:revert-layer !important}}", "<p>t</p>") },
	{ name: "F03 revert-layer !important rolls back through inverted order", html: page("@layer a{p{color:revert-layer !important}}@layer b{p{color:red !important}}", "<p>t</p>") },
	{ name: "F03 revert-layer through a custom property", html: page("@layer a{p{color:red}}@layer b{p{--c:revert-layer;color:var(--c)}}", "<p>t</p>") },
	{ name: "F03 revert-layer on the custom property itself", html: page("@layer a{:root{--c:red}}@layer b{:root{--c:revert-layer}}p{color:var(--c)}", "<p>t</p>") },
	{ name: "F03 revert-layer next to ordinary values", html: page("@layer a{p{color:red;background-color:yellow}}@layer b{p{color:revert-layer;background-color:lime}}", "<p>t</p>") },
	{ name: "F03 revert-layer in an unlayered rule rolls back to the last layer", html: page("@layer a{p{color:red}}@layer b{p{color:blue}}p{color:revert-layer}", "<p>t</p>") },
	{ name: "F03 revert-layer in inline style", html: page("@layer a{p{color:red}}p{color:blue}", "<p style=\"color: revert-layer\">t</p>") },
	{ name: "F03 all: revert-layer", html: page("@layer a{p{color:red;background-color:yellow}}@layer b{p{all:revert-layer}}", "<p>t</p>") },
	{ name: "F03 revert discards the author origin", html: page("@layer a{p{color:red}}@layer b{p{color:revert}}", "<p>t</p>") },
	{ name: "F03 revert-layer two layers deep", html: page("@layer a{p{color:red}}@layer b{p{color:blue}}@layer c{p{color:revert-layer}}", "<p>t</p>") },
	{ name: "F03 revert-layer chain", html: page("@layer a{p{color:red}}@layer b{p{color:revert-layer}}@layer c{p{color:revert-layer}}", "<p>t</p>") },
	{ name: "F03 revert-layer with a losing declaration in the same layer", html: page("@layer a{p{color:red}.x p{color:lime}}@layer b{p{color:revert-layer}}", "<div class=\"x\"><p>t</p></div>") }
];

const invalid: Case[] = [
	{ name: "F04 invalid identifier keeps the fallback", html: page("p{color:red;color:not-a-real-color}", "<p>t</p>") },
	{ name: "F04 invalid function arity keeps the fallback", html: page("p{color:red;color:rgb(1,2,3,4,5)}", "<p>t</p>") },
	{ name: "F04 unknown function keeps the fallback", html: page("p{color:red;color:future-color(1)}", "<p>t</p>") },
	{ name: "F04 invalid !important keeps the fallback", html: page("p{color:red !important;color:bogus !important}", "<p>t</p>") },
	{ name: "F04 invalid later rule keeps the earlier rule", html: page("p{color:red}.x{color:bogus}", "<p class=\"x\">t</p>") },
	{ name: "F04 invalid higher specificity keeps the lower", html: page("#i p{color:bogus}p{color:red}", "<div id=\"i\"><p>t</p></div>") },
	{ name: "F04 vendor function fallback", html: page("p{background-image:linear-gradient(red,red);background-image:-webkit-linear-gradient(blue,blue)}", "<p>t</p>") },
	{ name: "F04 vendor property fallback", html: page("p{-webkit-text-fill-color:red;color:blue}", "<p>t</p>") },
	{ name: "F04 shorthand then invalid longhand", html: page("p{margin:1px;margin-left:bogus}", "<p>t</p>") },
	{ name: "F04 longhand then invalid shorthand", html: page("p{margin-left:5px;margin:0 0 0 bogus}", "<p>t</p>") },
	{ name: "F04 invalid shorthand keeps the earlier shorthand", html: page("p{margin:3px;margin:0 bogus}", "<p>t</p>") },
	{ name: "F04 var() to an undefined property is invalid at computed-value time", html: page("p{color:red;color:var(--undefined)}", "<p>t</p>") },
	{ name: "F04 var() with a fallback", html: page("p{color:red;color:var(--undefined, blue)}", "<p>t</p>") },
	{ name: "F04 var() resolving to a valid value", html: page(":root{--c:blue}p{color:red;color:var(--c)}", "<p>t</p>") },
	{ name: "F04 var() resolving to an invalid value", html: page(":root{--c:bogus}p{color:red;color:var(--c)}", "<p>t</p>") },
	{ name: "F04 unknown property next to a valid one", html: page("p{colr:red;color:blue}", "<p>t</p>") },
	{ name: "F04 property name in capitals", html: page("p{COLOR:red}.x{Color:blue}", "<p class=\"x\">t</p>") },
	{ name: "F04 keyword in capitals", html: page("p{color:RED}", "<p>t</p>") },
	{ name: "F04 unit the browser rejects", html: page("p{margin-left:10px;margin-left:10bogus}", "<p>t</p>") },
	{ name: "F04 calc with a type mismatch", html: page("p{margin-left:10px;margin-left:calc(1px + 1)}", "<p>t</p>") },
	{ name: "F04 newer syntax the browser may reject", html: page("p{color:red;color:color-mix(in lab, red, blue)}", "<p>t</p>") },
	{ name: "F04 unknown at-rule between declarations", html: page("p{color:red;@bogus{};color:blue}", "<p>t</p>") },
	{ name: "F04 declaration with an escaped letter", html: page("p{color:red;color:bl\\ue}", "<p>t</p>") },
	{ name: "F04 custom property with a value no property accepts", html: page(":root{--x:}p{color:red}", "<p>t</p>") },
	{ name: "F04 !important with a space before the bang", html: page("p{color:red ! important}.x{color:blue}", "<p class=\"x\">t</p>") },
	{ name: "F04 important in capitals", html: page("p{color:red !IMPORTANT}.x{color:blue}", "<p class=\"x\">t</p>") }
];

const IMPORTED = "p{color:red}";

const imports: Case[] = [
	{ name: "F05 import into a named layer loses to unlayered", html: page("@import url(a.css) layer(base);p{color:blue}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import into an anonymous layer loses to unlayered", html: page("@import url(a.css) layer;p{color:blue}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import into a named layer ordered by a statement", html: page("@layer b, a;@import url(a.css) layer(a);@layer b{p{color:blue}}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import with a true supports condition", html: page("@import url(a.css) supports(display: flex);.unused{color:lime}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import with a false supports condition", html: page("@import url(a.css) supports(display: bogus);.unused{color:lime}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import with a false supports condition and a competing rule", html: page("@import url(a.css) supports(display: bogus);p{color:blue}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import with a selector supports condition", html: page("@import url(a.css) supports(selector(:has(p)));.unused{color:lime}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import for print only", html: page("@import url(a.css) print;p{color:blue}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import for screen", html: page("@import url(a.css) screen;.unused{color:lime}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import with layer, supports and media", html: page("@import url(a.css) layer(l) supports(color: red) screen;.unused{color:lime}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import with layer and false supports", html: page("@import url(a.css) layer(l) supports(color: bogus);p{color:blue}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 import string form with layer", html: page("@import \"a.css\" layer(l);p{color:blue}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 nested import carries its layer", html: page("@import url(a.css);p{color:blue}", "<p>t</p>"), files: { "a.css": "@import url(b.css) layer(l);", "b.css": IMPORTED } },
	{ name: "F05 nested import inside a layered import", html: page("@import url(a.css) layer(outer);p{color:blue}", "<p>t</p>"), files: { "a.css": "@import url(b.css);", "b.css": IMPORTED } },
	{ name: "F05 nested layered import competes with the importing sheet", html: page("@import url(a.css);", "<p>t</p>"), files: { "a.css": "@import url(b.css) layer(l);p{color:blue}", "b.css": "p{color:red}" } },
	{ name: "F05 layered import then unlayered rule of lower specificity", html: page("@import url(a.css) layer(l);p{color:blue}", "<p class=\"x\">t</p>"), files: { "a.css": ".x{color:red}" } },
	{ name: "F05 imported layer beats a later declared layer with important", html: page("@import url(a.css) layer(a);@layer b{p{color:blue !important}}", "<p>t</p>"), files: { "a.css": "p{color:red !important}" } },
	{ name: "F05 import from a link element with media", html: "<!DOCTYPE html><html><head><link rel=\"stylesheet\" href=\"a.css\" media=\"print\"><style>p{color:blue}</style></head><body><p>t</p></body></html>", files: { "a.css": IMPORTED } },
	{ name: "F05 import in a print style element", html: "<!DOCTYPE html><html><head><style media=\"print\">@import url(a.css);</style><style>p{color:blue}</style></head><body><p>t</p></body></html>", files: { "a.css": IMPORTED } },
	{ name: "F05 import after a layer statement in the same sheet", html: page("@layer a;@import url(a.css) layer(b);@layer a{p{color:blue}}", "<p>t</p>"), files: { "a.css": IMPORTED } },
	{ name: "F05 linked sheet importing a layer competes with a later sheet", html: "<!DOCTYPE html><html><head><link rel=\"stylesheet\" href=\"a.css\"><style>@layer b{p{color:blue}}</style></head><body><p>t</p></body></html>", files: { "a.css": "@import url(b.css) layer(a);", "b.css": "@layer a{p{color:red}}" } }
];

// the HTML minifier is off by default, so these run with every pass on, but for the hidden
// attribute, which the hidden-element removal would hide all the same
const emptyAttributes: Case[] = [
	{ name: "F21 empty class matched by [class]", html: page("[class]{color:red}", "<p class=\"\">t</p>") },
	{ name: "F21 empty class excluded by :not([class])", html: page("p:not([class]){color:blue}p{color:red}", "<p class=\"\">t</p>") },
	{ name: "F21 empty id matched by [id]", html: page("[id]{color:red}", "<p id=\"\">t</p>") },
	{ name: "F21 empty id matched by [id=\"\"]", html: page("[id=\"\"]{color:red}", "<p id=\"\">t</p>") },
	{ name: "F21 empty lang stops :lang inheritance", html: page(":lang(en){color:red}", "<div lang=\"en\"><p lang=\"\">t</p><p>u</p></div>") },
	{ name: "F21 empty lang matched by [lang=\"\"]", html: page("[lang=\"\"]{color:red}", "<div lang=\"en\"><p lang=\"\">t</p></div>") },
	{ name: "F21 empty title matched by [title]", html: page("[title]{color:red}", "<p title=\"\">t</p>") },
	{ name: "F21 empty style matched by [style]", html: page("[style]{color:red}", "<p style=\"\">t</p>") },
	{ name: "F21 empty onclick matched by [onclick] when scripts are kept", html: page("[onclick]{color:red}", "<p onclick=\"\">t</p>"), options: { ...ALL_PASSES_OPTIONS, blockScripts: false } },
	{ name: "F21 empty data attribute matched", html: page("[data-x]{color:red}", "<p data-x=\"\">t</p>") },
	{ name: "F21 empty alt matched on an image", html: page("img[alt]{outline:2px solid red}img{width:10px;height:10px}", "<img alt=\"\">") },
	{ name: "F21 empty value matched on an input", html: page("input[value]{color:red}", "<input value=\"\">") },
	{ name: "F21 empty href matched on a link", html: page("a[href]{color:red}", "<a href=\"\">t</a>") },
	{ name: "F21 empty hidden attribute hides", html: page("p{color:red}", "<p hidden=\"\">h</p><p>t</p>"), options: { ...DEFAULT_OPTIONS, compressHTML: true } },
	{ name: "F21 empty disabled attribute disables", html: page("input:disabled{color:red}", "<input disabled=\"\" value=\"t\">") },
	{ name: "F21 empty class and a sibling selector", html: page("[class] + p{color:red}", "<p class=\"\">t</p><p>u</p>") },
	{ name: "F21 empty attribute in :has", html: page("div:has([class]){color:red}", "<div><p class=\"\">t</p></div>") },
	{ name: "F21 empty for attribute", html: page("label[for]{color:red}", "<label for=\"\">t</label>") },
	{ name: "F21 empty name attribute", html: page("input[name]{color:red}", "<input name=\"\" value=\"t\">") }
];

await runCases([...scope, ...layers, ...revertLayer, ...invalid, ...imports, ...emptyAttributes.map(withAllPasses)]);

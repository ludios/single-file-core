// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// What random-pages.ts found, each page as it was shrunk, so that the finding stays pinned once
// the generator moves on. A case is known while the fix is pending; its KNOWN_BUGS switch in
// generator.ts says whether the random pages still avoid the construct.
import { runCases, page } from "./common.ts";
import type { Case } from "./common.ts";

const NESTED_IMPLICIT_SCOPE = "Chrome 155 scopes a prelude-less @scope nested in a style rule to the stylesheet's parent element, whatever the parent rule matches, and the pass removes its rules";
const NESTED_SCOPE = "the rules of a @scope nested in a style rule are removed";
const SCOPED_ANCESTOR = "in a @scope, a rule nested in a scoped rule that puts an ancestor before &, `b{.c &{}}`, is removed when the ancestor is outside the scope root, which Chrome lets it be";
const SCOPED_LIMIT = "in a @scope with a limit, a rule nested in a scoped rule, `:scope .c{& + .a{}}`, is removed when & is a limit element, which Chrome lets it be since only the subject has to be in scope";
const INVISIBLE_EMPTY_BOX = "an element with opacity: 0 or visibility: hidden and a box of no size counts as hidden and is removed, although its box still takes room: an inline-block holds its line and its margins, and a block lets through the margins of its children";
const HIDDEN_DESCENDANT = "the descendants of a hidden element are removed, so a :has() that matched one of them no longer matches";

const cases: Case[] = [
	{ name: "import inside @media is ignored", html: page("@media screen{@import url(f.css);}", "<li id=\"i1\">t</li>"), files: { "f.css": "#i1{color:red}" } },
	{ name: "import inside @layer is ignored", html: page("@layer a{@import \"f.css\";}", "<p class=\"b\">t</p>"), files: { "f.css": "p.b{display:flex}" } },
	{ name: "import after a style rule is ignored", html: page("p{color:blue}@import url(f.css);", "<p>t</p>"), files: { "f.css": "p{color:red}" } },
	{ name: "import after a layer statement is honored", html: page("@layer a;@import url(f.css);", "<p>t</p>"), files: { "f.css": "p{color:red}" } },
	{ name: "import after a charset is honored", html: page("@charset \"utf-8\";@import url(f.css);", "<p>t</p>"), files: { "f.css": "p{color:red}" } },
	{ name: "import inside a style rule is ignored", html: page("p{@import url(f.css);color:blue}", "<p>t</p>"), files: { "f.css": "p{color:red}" } },
	{ name: "hidden until-found stays until-found", html: page("a{color:red}", "<a hidden=\"until-found\">t</a><p>u</p>") },
	{ name: "hidden UNTIL-FOUND on a block stays until-found", html: page("div{color:red}", "<div hidden=\"UNTIL-FOUND\">t</div><p>u</p>") },
	{ name: "escaped letter in a color keyword", html: page(":root{border:bl\\ue}", "") },
	{ name: "escaped hex digit in a color keyword", html: page("p{color:r\\65 d}", "<p>t</p>") },
	{ name: "class added to a hidden element", html: page("* [class]:where(:not(.a)) + .c#i0{font-size:20px}", "<a hidden=\"\"></a><span class=\"c a d\" id=\"i0\"></span>"), known: "the capture adds class=\"sf-hidden\" to a hidden element, so a [class] selector starts matching it" },
	{ name: "empty class matched by [class]", html: page("[class]{color:red}", "<p class=\"\">t</p>") },
	{ name: "prelude-less @scope nested in a rule matching nothing", html: "<!DOCTYPE html><html><head></head><body><style>.none{@scope{&:not(.d){border-left-color:red !important}}}</style>t</body></html>", known: NESTED_IMPLICIT_SCOPE },
	{ name: "prelude-less @scope nested in a rule matching the parent", html: "<!DOCTYPE html><html><head></head><body><style>body{@scope{&{color:red}}}</style>t</body></html>", known: NESTED_IMPLICIT_SCOPE },
	{ name: "prelude-less @scope at the top of a body stylesheet", html: "<!DOCTYPE html><html><head></head><body><div><style>@scope{&{color:red}p{color:blue}}</style><p>t</p></div><p>u</p></body></html>" },
	{ name: "ancestor outside the scope root before & in a nested rule", html: page("@scope (.a, .b){b{.c &{> .b{color:rgb(1, 2, 3)}}}}", "<h2 class=\"c d\"><span class=\"d b\"><b><em class=\"b\"></em></b></span></h2>"), known: SCOPED_ANCESTOR },
	{ name: "limit element as & in a nested rule", html: page("@scope (.b) to (.c){:scope .c{& + .a{all:unset !important}}}", "<li class=\"b d\"><div class=\"b c\"></div><section class=\"a\"></section></li>"), known: SCOPED_LIMIT },
	{ name: "rule nested in a scope-relative rule", html: page("@scope (.a){> .b{&:not(.d){border:1px solid red}}}", "<span class=\"a\"><em class=\"b a\">t</em></span>"), known: "a rule nested in a rule whose selector starts with a combinator, directly inside @scope, is removed" },
	{ name: "@scope with a limit nested in a style rule", html: page(".c:is(.b){@scope (.b) to (.c){&:not(.d){border-left-color:rgb(1, 2, 3)}}}", "<em class=\"b c\"><em class=\"b\">t</em></em>"), known: NESTED_SCOPE },
	{ name: "@scope nested in a style rule", html: page(".a{@scope (.b){.c{color:red}}}", "<div class=\"a\"><div class=\"b\"><p class=\"c\">t</p></div></div>"), known: NESTED_SCOPE },
	{ name: "bare pseudo-element after a combinator", html: page("html .a ~ ::before{content:\"x\"}", "<b class=\"a\"></b><a>t</a>") },
	{ name: "nested selector list with :has() and :is(:hover)", html: page("* .c{em :not(#i3),* #i2:has(+ .b) + p.a:is(:hover, .a){color:blue}}", "<span class=\"c a\"><em></em></span><section class=\"a d\" id=\"i7\" data-k=\"v\">dolor</section>"), known: "a nested selector list holding `* #i2:has(+ .b) + p.a:is(:hover, .a)` is saved with the descendant combinator of its other item dropped, `em :not(#i3)` becoming `em:not(#i3)`, which matches the em itself; not triaged" },
	{ name: "@scope rule mixing & and a plain selector", html: page("@scope (#i2){html [class],& .a{display:contents;.a{display:unset}}}", "<a class=\"d\" id=\"i2\"><em class=\"d a b\"></em></a>"), known: "inside @scope, the rule nested in `html [class], & .a`, a list mixing an item with & and one without, is taken to match an element Chrome does not apply it to, and the parent's declaration is pruned; not triaged" },
	{ name: "pseudo-element on a universal subject", html: page("html .a ~ *::before{content:\"x\"}", "<b class=\"a\"></b><a>t</a>") },
	{ name: "nested selector starting like a declaration", html: page(".c{em :not(#i3),a:is(.b, .a){color:blue}}", "<span class=\"c\"><em>t</em></span>"), known: "css-tree parses a nested rule whose selector list starts with an identifier, a space and a colon, `em :not(#i3),a:is(.b, .a){…}`, as a declaration, and saves it as `em:not(#i3),…`, which matches the element itself" },
	{ name: ":last-child on the body's last element", html: page(".c:last-child{color:red}", "<p class=\"c\">t</p>") },
	{ name: ":nth-last-child(1) on the body's last element", html: page("body > .d:nth-last-child(1){&.b{.a{white-space:break-spaces}}}", "<h2 class=\"d b\"><em class=\"a\">t</em></h2>") },
	{ name: ":only-child on the body's only element", html: page("div:only-child{list-style:inside !important}", "<div>t</div>") },
	{ name: ":last-child inside a container", html: page(".c:last-child{color:red}", "<div><p class=\"c\">t</p></div>") },
	{ name: ":defined keeps its specificity", html: page(":scope .c{border-inline-start-color:transparent}.b:defined{border-color:rgb(1, 2, 3)}", "<li class=\"c b a\">t</li>") },
	{ name: ":defined after a combinator keeps its specificity", html: page("html .a{color:red}html :defined{color:blue}", "<p class=\"a\">t</p>") },
	{ name: "display: contents with opacity 0 keeps its children", html: page(".a{opacity:0}", "<span class=\"a\" style=\"display:contents\"><em>sit</em></span>") },
	{ name: "display: contents with visibility hidden keeps its children's boxes", html: page(".a{display:contents;visibility:hidden}", "<a class=\"a\"><span>ipsum</span></a>") },
	{ name: "empty inline-block with opacity 0 holds its line", html: page("em{display:inline-block;opacity:0}", "<div><em></em></div>"), known: INVISIBLE_EMPTY_BOX },
	{ name: "empty inline-block with visibility hidden holds its margin", html: page("b{display:inline-block;margin-left:1em;visibility:hidden}", "<span><b></b></span>"), known: INVISIBLE_EMPTY_BOX },
	{ name: "empty block with opacity 0 lets its child's margins through", html: page("div{width:min-content;opacity:0}", "<div><h2></h2></div>"), known: INVISIBLE_EMPTY_BOX },
	{ name: ":has() of an element inside a hidden one", html: page("*:has(.c){border-inline-start-color:transparent}", "<h2 hidden=\"\"><a class=\"d a c\"></a></h2>"), known: HIDDEN_DESCENDANT },
	{ name: "import after a layer statement between imports", html: page("@import \"f0.css\";", "<em class=\"a b\">t</em>"), files: { "f0.css": "@import url(f2.css);@layer a;@import url(f1.css);", "f1.css": ".b.a{background-color:blue}", "f2.css": "" } },
	{ name: "hidden element matching :has() before a sibling combinator", html: page(":has(.c) ~ *{display:block !important}", "<div hidden=\"\"><p class=\"b c\"></p></div><b></b>"), known: "removeHiddenElements removes a hidden element that matches the :has() left of a ~ combinator, so the sibling after it no longer matches" },
	{ name: "imports three levels deep with layers", html: page("@import url(f0.css);", "<p>t</p>"), files: { "f0.css": "@import url(f1.css) layer(a);", "f1.css": "@layer c, a;@import \"f2.css\" layer(b.c) screen;", "f2.css": "@import \"f4.css\" layer(a.b);", "f4.css": "*{margin-left:auto}" } },
	{ name: "print style in the body keeps its sibling position", html: page("body > :first-child{color:red}", "<style media=\"print\"></style><p>t</p>"), known: "a body style whose media never matches the screen is removed with the alternative medias, so the elements after it move up one sibling position" },
	{ name: "::before nested in a list led by & under a pseudo-element parent", html: page(".c,::marker{&.b,.a{&::before{content:\"x\"}}}", "<p class=\"c\"><a class=\"a\">t</a></p>"), known: "under a parent list holding a pseudo-element, Chrome 155 computes but does not draw the ::before of a rule nested in a list led by a compound on &, `&.b,.a`; the pass removes `&.b` as matching nothing, and the ::before appears" },
	{ name: ":has() of a hidden element's descendant", html: page(":root :has(.c){margin:1px 2px 3px 4px}", "<b hidden=\"\"><a class=\"c d\"></a></b>"), known: "a hidden element is saved as an empty shell, so a :has() that matched one of its descendants no longer does" }
];

await runCases(cases);

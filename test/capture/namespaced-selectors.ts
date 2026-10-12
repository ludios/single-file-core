// Model-output: Claude Opus 5.5
import { capture, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";

// querySelectorAll has no namespaces, so a namespaced type selector is queried with its prefix
// stripped: `svg|a` as `a`. That is right for reachability and wrong for the cascade, where the
// pass took the stripped match as definite, so `svg|a { color: red }` registered on every HTML link
// and pruned `a { color: blue }`: blue live, black saved in Chromium. A selector carrying a
// namespace is now unqueryable, kept when its stripped form matches and never in the cascade.
const NAMESPACE = "@namespace svg url(http://www.w3.org/2000/svg);";

const cases = [
	{
		label: "a namespaced selector leaves the plain rule it would beat alone",
		css: NAMESPACE + " a { color: blue } svg|a { color: red }",
		body: "<a>x</a>",
		kept: ["a{color:blue}", "svg|a{color:red}"],
		removed: []
	},
	{
		label: "a namespaced selector matching no element of that name is removed",
		css: NAMESPACE + " svg|circle { fill: red }",
		body: "<a>x</a>",
		kept: [],
		removed: ["circle"]
	},
	{
		label: "a namespaced selector inside :is() is never removed",
		css: NAMESPACE + " :is(svg|circle) { fill: red }",
		body: "<a>x</a>",
		kept: [":is(svg|circle){fill:red}"],
		removed: []
	},
	{
		label: "control: the plain rule still loses to a plain later rule",
		css: NAMESPACE + " a { color: blue } a { color: red }",
		body: "<a>x</a>",
		kept: ["a{color:red}"],
		removed: ["blue"]
	},
	// A prefix-less @namespace declares the default namespace, and selectors-4 §5.3 is explicit that
	// it reaches every compound, not only the ones carrying a type selector: "If a default namespace
	// is declared, compound selectors without type selectors in them still only match elements in
	// that default namespace". The §3.5 and §3.6 wording about an explicit universal or type selector
	// is the subject-compound exception inside :is() and :not(), and reading it as the general rule
	// is what left the first version of this fix limited to type selectors.
	// Measured 2026-09-22 in Chromium 151, Firefox 153 and WebKit 26.5, all three agreeing: a class
	// selector under an SVG default namespace does NOT match an HTML element, the same class under an
	// XHTML default namespace DOES, that XHTML-defaulted class does NOT match an inline <svg><text>,
	// and an SVG-defaulted one DOES. querySelectorAll has no namespace notion and the document can
	// hold foreign elements, so no per-selector test can tell those apart: a sheet declaring any
	// default namespace has every selector of it treated as unqueryable. That still removes a rule
	// whose stripped form matches nothing, because dropping the namespace constraint only widens the
	// match set, and it never lets such a rule prune what it appears to beat. Inside :not() the
	// widening turns into a narrowing (WPT css/selectors/not-default-ns-003): under the XHTML default
	// namespace, an SVG text.a matches `*|text:not(text.a)` because the `text` inside is XHTML only,
	// while querySelectorAll matches nothing. So under a default namespace, a selector with a
	// selector argument in a functional pseudo-class is never removed.
	{
		label: "a foreign default namespace leaves the plain rule its type selector would beat alone",
		css: "@namespace url(http://www.w3.org/2000/svg); .link { color: blue } a { color: red }",
		body: "<a class=\"link\">x</a>",
		kept: [".link{color:blue}", "a{color:red}"],
		removed: []
	},
	{
		label: "a foreign default namespace reaches a class selector too",
		css: "@namespace url(http://www.w3.org/2000/svg); .link { color: blue } .link { color: red }",
		body: "<a class=\"link\">x</a>",
		kept: [".link{color:blue}", ".link{color:red}"],
		removed: []
	},
	{
		label: "the xhtml default namespace is not inert either",
		css: "@namespace url(http://www.w3.org/1999/xhtml); a { color: blue } a { color: red }",
		body: "<a>x</a>",
		kept: ["a{color:blue}", "a{color:red}"],
		removed: []
	},
	{
		label: "a default namespace does not keep a rule matching no element of that name",
		css: "@namespace url(http://www.w3.org/2000/svg); circle { fill: red }",
		body: "<a>x</a>",
		kept: [],
		removed: ["circle"]
	},
	{
		label: "a default namespace keeps a rule whose :not() matches nothing stripped",
		css: "@namespace url(http://www.w3.org/1999/xhtml); *|text:not(text.a) { fill: red }",
		body: "<svg><text class=\"a\">x</text></svg>",
		kept: ["*|text:not(text.a){fill:red}"],
		removed: []
	},
	{
		label: "control: a prefixed namespace declaration leaves the default alone",
		css: NAMESPACE + " a { color: blue } a { color: red }",
		body: "<a>x</a>",
		kept: ["a{color:red}"],
		removed: ["blue"]
	},
	// A browser drops a whole rule when a selector of its list names a prefix the sheet does not
	// declare. Removing that selector as unmatched would leave a valid rule, so the rule is left as
	// written and out of the cascade.
	{
		label: "an undeclared prefix leaves its rule as written",
		css: "a { color: blue } y|x, a { color: red }",
		body: "<a>x</a>",
		kept: ["a{color:blue}", "y|x,a{color:red}"],
		removed: []
	},
	// A @namespace after a rule other than @charset, @import, @namespace or a leading @layer
	// statement is ignored, and the empty block before it, which the pass removes, would make it
	// valid in the saved page (WPT css-conditional/at-supports-namespace-001), so it is dropped.
	{
		label: "a @namespace after a block is dropped",
		css: "@supports (display: block) {} " + NAMESPACE + " a { color: blue } svg|a { color: red }",
		body: "<a>x</a>",
		kept: ["a{color:blue}", "svg|a{color:red}"],
		removed: ["@namespace", "@supports"]
	},
	{
		label: "control: a @namespace after @charset, a @layer statement and an @import is kept",
		css: "@charset \"utf-8\"; @layer a; @import url(data:text/css,b{}); " + NAMESPACE + " svg|a { color: red }",
		body: "<a>x</a>",
		kept: ["@namespace svg"],
		removed: []
	},
	{
		label: "but not after a @layer statement that follows it",
		css: NAMESPACE + " @layer a; @namespace h url(http://www.w3.org/1999/xhtml); h|a { color: red }",
		body: "<a>x</a>",
		kept: ["@namespace svg", "h|a{color:red}"],
		removed: ["@namespace h"]
	}
];

let failed = false;

for (const testCase of cases) {
	const page = html(testCase.body, "<style>" + testCase.css + "</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true });
	const styleText = content.substring(content.indexOf("<style>"), content.indexOf("</style>"));
	testCase.kept.forEach(fragment => check(testCase.label + ", kept " + fragment, styleText.includes(fragment), true));
	testCase.removed.forEach(fragment => check(testCase.label + ", removed " + fragment, styleText.includes(fragment), false));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

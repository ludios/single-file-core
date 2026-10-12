// Model-output: Claude Fable 5.1
// The web-platform-tests for the cascade, selectors, nesting, shadow trees and conditional rules,
// each loaded as it is and taken through a round trip. The tests were written to pin the browser's
// behaviour on exactly the constructs the unused-styles pass models, so a page the pass saves
// differently from how the browser rendered it is a construct the model gets wrong. A test's own
// verdict is not read: a test the browser fails still has to be saved as it rendered.
//
// The corpus is a sparse checkout of https://github.com/web-platform-tests/wpt next to this
// repository, or wherever WPT_DIR points; without one the suite is skipped, since the corpus is
// not this repository's to ship:
//
//   git clone --depth 1 --filter=blob:none --sparse https://github.com/web-platform-tests/wpt ../wpt
//   git -C ../wpt sparse-checkout set css/css-cascade css/selectors css/css-nesting css/css-shadow css/css-conditional css/support resources common fonts
//
// The known failures below were recorded at the revision in TESTED_REVISION; a checkout at another
// revision is run all the same, with a note, since a test added or changed since may well differ.
import { runCases, startHarness } from "./common.ts";
import type { Case } from "./common.ts";

const WPT_DIR = Deno.env.get("WPT_DIR") || new URL("../../../wpt", import.meta.url).pathname;
const TESTED_REVISION = "fea973d923cafb504cdca781c77fb782553d1459";
const DIRECTORIES = ["css/css-cascade", "css/selectors", "css/css-nesting", "css/css-shadow", "css/css-conditional"];
// What is not a fixture: a crash test asserts nothing about rendering, a manual test waits for a
// person, idlharness and the parsing directories test the CSSOM, a -ref file or a reference
// directory holds the rendering a test is compared against, a print test renders for paper, an
// animation or transition is at another point in time by the time the saved page is measured,
// a test of focus, hover, scrolling, form validity, popovers, dialogs or the top layer measures a
// state that markup cannot carry into the saved page, a playing video is never still, and
// style-range-dynamic measures a web font whose loading races the measurement.
const EXCLUDED = /crash|manual|idlharness|-ref\.|\/reference\/|\/support\/|\/resources\/|\/parsing\/|animation|transition|-print|focus|hover|active|scroll-state|user-valid|user-invalid|valid-invalid|placeholder-shown|popover|dialog|top-layer|fullscreen|modal|visited|target|cue|video|style-range-dynamic/;
// A testharness test keeps changing the page until its tests are done and its results are
// rendered, so the page is measured once the summary exists, or after a while for a test that
// never finishes. The results are then removed: testharness builds its table with DOM calls, so
// the rows have no tbody, and the parser of the saved page gives them one.
const SETTLE = `new Promise(resolve => {
	if (typeof add_completion_callback !== "function" || document.getElementById("summary")) {
		resolve();
		return;
	}
	add_completion_callback(() => setTimeout(resolve, 0));
	setTimeout(resolve, 3000);
}).then(() => document.getElementById("log")?.remove())`;

// Tests known to differ after a round trip, each with the reason, so that the suite is green
// while a fix is pending and goes red when the fix lands and the entry is stale. The reasons
// are collected in ai-code-reviews/global-todo.md.
const REVIVED_RULE = "an @import or @namespace the browser ignores because a rule precedes it is revived when the capture removes that rule or inlines the import";
const NESTED_SCOPE = "the rules of a @scope nested in a style rule are removed";
const NESTED_LAYER_STATEMENT = "a @layer statement nested in a style rule is invalid and sets no order, but the pass counts it";
const SHEET_STATE = "a stylesheet the browser has disabled is saved as an ordinary active one";
const SCRIPT_SHADOW = "a closed shadow root attached by a script, as a custom element's constructor does, is not in the saved page";
const NAMESPACE_LOST = "an element a script created in another namespace with the name of an HTML element is reparsed as that HTML element";
const SELECTOR_NAMESPACE = "a default @namespace restricts the compounds inside :not() as well, which querySelectorAll ignores, so the rule is removed as unmatched";
const CANVAS = "a canvas is saved with its image as a background, which is not a cascade difference";
const GROUPED_IMAGE = "a repeated image is saved as a background drawn through a custom property, which is not a cascade difference";
const STYLE_QUERY = "a container style() query over attr() or a custom property is evaluated afresh in the saved page; not triaged";
const LAYOUT_UNTRIAGED = "the layout of the saved page differs; not triaged";
const KNOWN_FAILURES: Record<string, string> = {
	"css/css-cascade/presentational-hints-rollback.html": GROUPED_IMAGE,
	"css/css-cascade/revert-val-008.html": LAYOUT_UNTRIAGED + " (h1 margins)",
	"css/css-cascade/revert-val-009.html": LAYOUT_UNTRIAGED + " (h1 margins)",
	"css/css-cascade/revert-val-010.html": LAYOUT_UNTRIAGED + " (h1 margins)",
	"css/css-conditional/at-media-003.html": REVIVED_RULE,
	"css/css-conditional/at-media-content-001.html": REVIVED_RULE,
	"css/css-conditional/at-supports-045.html": REVIVED_RULE,
	"css/css-conditional/at-supports-content-001.html": REVIVED_RULE,
	"css/css-conditional/at-supports-namespace-001.html": REVIVED_RULE,
	"css/css-conditional/at-supports-namespace-002.html": REVIVED_RULE,
	"css/css-conditional/container-queries/canvas-as-container-001.html": CANVAS,
	"css/css-conditional/container-queries/canvas-as-container-002.html": CANVAS,
	"css/css-conditional/container-queries/canvas-as-container-003.html": CANVAS,
	"css/css-conditional/container-queries/canvas-as-container-004.html": CANVAS,
	"css/css-conditional/container-queries/canvas-as-container-005.html": CANVAS,
	"css/css-conditional/container-queries/canvas-as-container-006.html": CANVAS,
	"css/css-conditional/container-queries/custom-property-style-queries.html": "the whitespace inside a custom property value is collapsed when the stylesheet is regenerated, and a style() query compares the value as written",
	"css/css-conditional/container-queries/query-style-color.html": "the style attribute is rewritten, so a ::before whose content is attr(style) shows other text",
	"css/css-conditional/container-queries/container-units-svglength.html": "an SVG rect whose width attribute uses container query units is saved at the resolved size; not triaged",
	"css/css-conditional/container-queries/inline-size-bfc-floats.html": LAYOUT_UNTRIAGED,
	"css/css-conditional/container-queries/percentage-padding-orthogonal.html": LAYOUT_UNTRIAGED,
	"css/css-conditional/container-queries/style-query-attr-change-svg.html": STYLE_QUERY,
	"css/css-conditional/container-queries/style-query-custom-attr-change-named-container.html": STYLE_QUERY,
	"css/css-conditional/container-queries/style-query-custom-attr-change.html": STYLE_QUERY,
	"css/css-nesting/conditional-rules.html": NESTED_SCOPE,
	"css/css-nesting/nest-containing-forgiving.html": "a nested :is() list with an invalid item next to & is forgiving in Chrome, but the pass cannot parse it and removes the rule",
	"css/css-nesting/nesting-layer.html": NESTED_LAYER_STATEMENT,
	"css/css-nesting/nesting-revert-rule.html": "removing an empty nested rule merges the nested declarations around it into one rule, which changes what revert-rule reverts",
	"css/css-shadow/css-scoping-shadow-slotted-nested.html": "a ::slotted() rule in a shadow tree whose slot is itself slotted into an inner shadow tree is removed",
	"css/css-shadow/part/complex-non-matching.html": SCRIPT_SHADOW,
	"css/css-shadow/part/exportparts-different-scope.html": SCRIPT_SHADOW,
	"css/css-shadow/part/interaction-with-nested-pseudo-class.html": SCRIPT_SHADOW,
	"css/css-shadow/shadow-disabled-sheet-001.html": SHEET_STATE + " (review finding F14)",
	"css/css-shadow/shadow-host-with-before-after.html": SCRIPT_SHADOW,
	"css/css-shadow/slot-non-html-display-value.html": NAMESPACE_LOST,
	"css/css-shadow/slotted-user-agent-part-invalidation.html": "a ::slotted(details)::details-content rule is removed",
	"css/selectors/attribute-selectors/attribute-case/value-case-sensitivity-svg.html": NAMESPACE_LOST,
	"css/selectors/attribute-selectors/style-attribute-selector.html": "the style attribute is rewritten, so an attribute selector on its text stops matching",
	"css/selectors/dir-style-04.html": "the trailing space of a span's text is collapsed by the HTML minifier, which moves the next span by a hundredth of a pixel",
	"css/selectors/i18n/lang-pseudo-class-across-shadow-boundaries.html": SCRIPT_SHADOW,
	"css/selectors/not-default-ns-003.html": SELECTOR_NAMESPACE,
	"css/selectors/nth-of-type-namespace.html": NAMESPACE_LOST,
	"css/selectors/selectors-case-sensitive-001.html": "a type selector written as an escaped non-ASCII code point is lowercased with Unicode rules, so the Kelvin sign becomes k and the rule no longer matches"
};

// Every .html test under the directory, in any depth.
async function listTests(directory: string): Promise<string[]> {
	const paths = [];
	for await (const entry of Deno.readDir(directory)) {
		const path = directory + "/" + entry.name;
		if (entry.isDirectory) {
			paths.push(...await listTests(path));
		} else if (entry.name.endsWith(".html")) {
			paths.push(path);
		}
	}
	return paths;
}

// The revision of the checkout, from git, or what git said when it could not tell.
async function checkoutRevision(): Promise<string> {
	const { code, stdout, stderr } = await new Deno.Command("git", { args: ["-C", WPT_DIR, "rev-parse", "HEAD"], stdout: "piped", stderr: "piped" }).output();
	return new TextDecoder().decode(code === 0 ? stdout : stderr).trim();
}

try {
	await Deno.stat(WPT_DIR + "/resources/testharness.js");
} catch {
	console.log("SKIP no web-platform-tests checkout at " + WPT_DIR + "; the top of this file says how to get one");
	Deno.exit(0);
}
const revision = await checkoutRevision();
if (revision !== TESTED_REVISION) {
	console.log("note: the checkout is at " + revision + ", the known failures were recorded at " + TESTED_REVISION);
}

const cases: Case[] = [];
for (const directory of DIRECTORIES) {
	for (const path of await listTests(WPT_DIR + "/" + directory)) {
		const name = path.substring(WPT_DIR.length + 1);
		if (!EXCLUDED.test(name)) {
			cases.push({ name, url: "", settle: SETTLE, known: KNOWN_FAILURES[name] });
		}
	}
}
cases.sort((a, b) => a.name < b.name ? -1 : 1);

const harness = await startHarness(6);
harness.mount("/", WPT_DIR);
cases.forEach(testCase => testCase.url = harness.origin + "/" + testCase.name);
await runCases(cases, { tabs: 6, harness, blame: false });

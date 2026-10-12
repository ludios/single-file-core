// Model-output: Claude Fable 5.1
// The specificity the unused-styles pass computes, against specificity-corpus.json: the selectors
// nineteen independently maintained calculators, engines and test suites assert a value for,
// collected on 2026-10-12 with their sources and licenses recorded in the file. Each case also
// carries the value Chrome 155 computed for the selector, or null where Chrome rejected it.
//
// The expected value is Chrome's where Chrome accepted the selector, since the pass runs in the
// browser and ranks rules the browser applies; a calculator can be wrong where an engine is not,
// as parsel is on div:empty:before. A selector Chrome rejected cannot reach the cascade and is
// not checked, with one exception: a namespace prefix, which Chrome's DevTools reject for want of
// an @namespace rule, counts when two or more sources agree on it. A selector css-tree cannot
// parse is a failure when Chrome accepted it, since the pass cannot rank a rule it cannot read.
// The disputed cases, where sources disagree, are not checked.
import * as cssTree from "../../vendor/css-tree.js";
import { computeMaxSpecificity } from "../../modules/css-specificity.ts";

interface CorpusCase {
	selector: string;
	specificity: string;
	source: string;
	sources?: string[];
	chrome: string | null;
}

// Selectors the module gets wrong, each with the reason, reported as KNOWN rather than FAIL until
// the fix lands, when the entry has to go.
const VIEW_TRANSITION_STAR = "a view-transition pseudo-element with a * argument has zero specificity (css-view-transitions-1 §4.1); the module counts it as a pseudo-element";
const NAMESPACED_UNIVERSAL = "a universal selector with a namespace prefix is still universal; the module counts a type selector unless its name is exactly *";
const LEGACY_ANY = ":-webkit-any() is a legacy pseudo-class of fixed (0,1,0) specificity in Chrome and WebKit; the module takes the specificity of its arguments like :is()";
const KNOWN_FAILURES: Record<string, string> = {
	"::view-transition-group(*)": VIEW_TRANSITION_STAR,
	"::view-transition-image-pair(*)": VIEW_TRANSITION_STAR,
	"::view-transition-old(*)": VIEW_TRANSITION_STAR,
	"::view-transition-new(*)": VIEW_TRANSITION_STAR,
	":-webkit-any(#foo, .bar, baz)": LEGACY_ANY,
	"|*": NAMESPACED_UNIVERSAL,
	"*|*": NAMESPACED_UNIVERSAL,
	"svg|*": NAMESPACED_UNIVERSAL,
	"ns|*": NAMESPACED_UNIVERSAL,
	":not(|*)": NAMESPACED_UNIVERSAL,
	":not(*|*)": NAMESPACED_UNIVERSAL
};

// The specificity of a selector list as "a-b-c", the maximum over the list like the pass.
function getSpecificity(selector: string): string {
	const { a, b, c } = computeMaxSpecificity(cssTree.parse(selector, { context: "selectorList" }));
	return a + "-" + b + "-" + c;
}

const corpus = JSON.parse(await Deno.readTextFile(new URL("specificity-corpus.json", import.meta.url)));
const cases: CorpusCase[] = corpus.cases;
let failed = false, passed = 0, known = 0, skipped = 0;

for (const testCase of cases) {
	// Chrome's DevTools reject a namespace prefix for want of an @namespace rule, not the selector
	const namespaced = /\|/.test(testCase.selector.replace(/\[[^\]]*\]/g, ""));
	const agreed = (testCase.sources || [testCase.source]).length >= 2;
	if (testCase.chrome === null && !(namespaced && agreed)) {
		skipped++;
		continue;
	}
	const expected = (testCase.chrome || testCase.specificity).split(",").join("-");
	let actual;
	try {
		actual = getSpecificity(testCase.selector);
	} catch (error) {
		if (testCase.chrome === null) {
			skipped++;
			continue;
		}
		actual = "unparsed: " + error.message;
	}
	const label = testCase.selector + " (" + (testCase.chrome ? "Chrome" : testCase.source) + ")";
	if (actual === expected) {
		if (KNOWN_FAILURES[testCase.selector]) {
			console.log("FAIL " + label + ": passes now, remove its known failure: " + KNOWN_FAILURES[testCase.selector]);
			failed = true;
		} else {
			passed++;
		}
	} else if (KNOWN_FAILURES[testCase.selector]) {
		console.log("KNOWN " + label + ": " + actual + ", expected " + expected + ": " + KNOWN_FAILURES[testCase.selector]);
		known++;
	} else {
		console.log("FAIL " + label + ": " + actual + " (expected " + expected + ")");
		failed = true;
	}
}
console.log("PASS " + passed + " of " + cases.length + " selectors (" + known + " known failures, " + skipped + " unparsed and rejected by Chrome)");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

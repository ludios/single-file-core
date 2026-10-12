// Model-output: Claude Fable 5.1
// Model-output: Claude Opus 5.5
// What every suite in this directory does with its cases: one round trip each, a PASS or FAIL
// line per case in the format test/run.ts counts, and the exit code. A FAIL line is followed by
// the differences the browser measured, the passes that take the blame, and the directory holding
// the page before and after, for a look in a browser.
import { Harness, DEFAULT_OPTIONS, ALL_PASSES_OPTIONS, formatDifferences } from "./harness.ts";
import { ChromeUnavailable } from "./chrome.ts";
import type { Fixture } from "./harness.ts";

interface Case extends Fixture {
	// the capture options, the extension's defaults unless given
	options?: Record<string, unknown>;
	// why this case is known to fail; a known failure is reported as KNOWN rather than FAIL, and a
	// known failure that passes is a FAIL, so that the reason is removed when the fix lands
	known?: string;
}

export { runCases, startHarness, runInParallel, page, withAllPasses };
export type { Case };

// A page with the stylesheet in its head and the markup in its body.
function page(css: string, body: string, head = ""): string {
	return "<!DOCTYPE html><html><head><style>" + css + "</style>" + head + "</head><body>" + body + "</body></html>";
}

// The case with every pass that rewrites the page on, unless it gives its own options: for the
// cases about a pass the extension leaves off.
function withAllPasses(testCase: Case): Case {
	return { options: ALL_PASSES_OPTIONS, ...testCase };
}

// Prints the line test/run.ts reports a skipped suite by and leaves with success: the suite ran
// nothing, which is not a failure of the code under test.
function skip(reason: string): never {
	console.log("SKIP " + reason);
	Deno.exit(0);
}

// Starts the harness, or skips the suite where there is no browser to drive.
async function startHarness(tabs: number): Promise<Harness> {
	try {
		return await Harness.start({ tabs });
	} catch (error) {
		if (error instanceof ChromeUnavailable) {
			return skip(error.message);
		}
		throw error;
	}
}

// Applies `work` to every item, `workers` at a time, and resolves to the results in the items'
// order. Each worker takes the next item once its own is done.
async function runInParallel<T, R>(items: T[], workers: number, work: (item: T) => Promise<R>): Promise<R[]> {
	const results: R[] = [];
	let next = 0;
	await Promise.all(Array.from({ length: workers }, async () => {
		for (let index = next++; index < items.length; index = next++) {
			results[index] = await work(items[index]);
		}
	}));
	return results;
}

// Runs one case and prints its line. Resolves to whether the case counts as passed: a measured
// difference on a case marked known does, an error never does, since a capture that stopped
// working is news whatever the case was known for.
async function runCase(harness: Harness, testCase: Case, blame: boolean): Promise<boolean> {
	const options = testCase.options || DEFAULT_OPTIONS;
	let result;
	try {
		result = await harness.roundTrip(testCase, options, { keepPages: !testCase.known });
	} catch (error) {
		console.log("FAIL " + testCase.name + "\n   error: " + error.message);
		return false;
	}
	if (result.unstable) {
		// neither a pass nor a failure: the page could not be measured, which the runner does not count
		console.log("UNSTABLE " + testCase.name + ": the page went on changing while it was saved");
		return true;
	}
	if (!result.differences.length) {
		if (testCase.known) {
			console.log("FAIL " + testCase.name + ": passes now, remove its known failure: " + testCase.known);
			return false;
		}
		console.log("PASS " + testCase.name);
		return true;
	}
	if (testCase.known) {
		console.log("KNOWN " + testCase.name + ": " + testCase.known);
		return true;
	}
	const lines = [formatDifferences(result.differences)];
	if (blame) {
		const blamed = await harness.blame(testCase, options);
		lines.push("blamed: " + (blamed.length ? blamed.join(", ") : "no single pass"));
	}
	lines.push("pages: " + result.artifacts);
	console.log("FAIL " + testCase.name + "\n" + lines.join("\n").split("\n").map(line => "   " + line).join("\n"));
	return false;
}

// Runs the cases, `tabs` round trips at a time, and exits non-zero when any failed. The arguments
// of the suite select cases by name, so that one can be rerun alone. Blaming a failure costs a
// round trip per pass, which a corpus with many failures to triage does without. A harness the
// caller started is closed here all the same: the suite ends in an exit, and Chrome would outlive it.
async function runCases(cases: Case[], { tabs = 4, harness, blame = true }: { tabs?: number, harness?: Harness, blame?: boolean } = {}): Promise<void> {
	const filters = Deno.args.filter(argument => !argument.startsWith("--"));
	const selected = filters.length ? cases.filter(testCase => filters.some(filter => testCase.name.includes(filter))) : cases;
	const names = new Set();
	for (const testCase of selected) {
		if (names.has(testCase.name)) {
			throw new Error("two cases are named " + testCase.name);
		}
		names.add(testCase.name);
	}
	harness = harness || await startHarness(tabs);
	const started = performance.now();
	let failed = 0;
	try {
		const passed = await runInParallel(selected, tabs, testCase => runCase(harness, testCase, blame));
		failed = passed.filter(ok => !ok).length;
	} finally {
		await harness.close();
	}
	console.log(selected.length + " cases in " + Math.round((performance.now() - started) / 1000) + " s");
	if (failed) {
		console.log("FAILED");
		Deno.exit(1);
	}
	console.log("OK");
}

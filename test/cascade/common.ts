// Model-output: Claude Fable 5.1
// What every suite in this directory does with its cases: one round trip each, a PASS or FAIL
// line per case in the format test/run.ts counts, and the exit code. A FAIL line is followed by
// the differences the browser measured, the passes that take the blame, and the directory holding
// the page before and after, for a look in a browser.
import { Harness, DEFAULT_OPTIONS, formatDifferences } from "./harness.ts";
import type { Fixture } from "./harness.ts";

interface Case extends Fixture {
	// the capture options, the extension's defaults unless given
	options?: Record<string, unknown>;
	// why this case is known to fail; a known failure is reported as KNOWN rather than FAIL, and a
	// known failure that passes is a FAIL, so that the reason is removed when the fix lands
	known?: string;
}

export { runCases, page };
export type { Case };

// A page with the stylesheet in its head and the markup in its body.
function page(css: string, body: string, head = ""): string {
	return "<!DOCTYPE html><html><head><style>" + css + "</style>" + head + "</head><body>" + body + "</body></html>";
}

// Runs the cases, `tabs` round trips at a time, and exits non-zero when any failed. The arguments
// of the suite select cases by name, so that one can be rerun alone. Blaming a failure costs a
// round trip per pass, which a corpus with many failures to triage does without.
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
	harness = harness || await Harness.start({ tabs });
	const started = performance.now();
	let failed = 0;
	const queue = [...selected];
	await Promise.all(Array.from({ length: tabs }, async () => {
		for (let testCase = queue.shift(); testCase; testCase = queue.shift()) {
			failed += await runCase(harness, testCase, blame) ? 0 : 1;
		}
	}));
	// closed here whoever started it: the suite ends in an exit, and Chrome would outlive it
	await harness.close();
	console.log(selected.length + " cases in " + Math.round((performance.now() - started) / 1000) + " s");
	if (failed) {
		console.log("FAILED");
		Deno.exit(1);
	}
	console.log("OK");
}

async function runCase(harness: Harness, testCase: Case, blame: boolean): Promise<boolean> {
	const options = testCase.options || DEFAULT_OPTIONS;
	let lines;
	try {
		const result = await harness.roundTrip(testCase, options);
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
		lines = [formatDifferences(result.differences)];
		if (blame && !testCase.known) {
			const blamed = await harness.blame(testCase, options);
			lines.push("blamed: " + (blamed.length ? blamed.join(", ") : "no single pass"));
		}
		lines.push("pages: " + result.artifacts);
	} catch (error) {
		lines = ["error: " + error.message];
	}
	if (testCase.known) {
		console.log("KNOWN " + testCase.name + ": " + testCase.known);
		return true;
	}
	console.log("FAIL " + testCase.name + "\n" + lines.join("\n").split("\n").map(line => "   " + line).join("\n"));
	return false;
}

// Model-output: Claude Fable 5.1
// Model-output: Claude Opus 5.5
// Random pages through the round trip: generator.ts builds a page from a seed, the browser says
// how it renders, the capture saves it, and the saved page has to render the same. The hand-written
// suites pin the constructs someone thought of; this one combines them, which is where a cascade
// model breaks. A failing page is shrunk to the smallest page that still fails and printed as one
// line, ready to be pasted into a suite with the name of what it found. Odd seeds run with every
// pass on, so that the passes the extension leaves off are combined too, and even seeds with the
// extension's defaults.
//
//   deno run -A test/cascade/random-pages.ts                 the fixed seeds, which is what test/run.ts runs
//   deno run -A test/cascade/random-pages.ts --seed=500 --count=1000   a longer search from another seed
//   deno run -A test/cascade/random-pages.ts --seed=17 --count=1       one page, to reproduce
import { DEFAULT_OPTIONS, ALL_PASSES_OPTIONS, formatDifferences } from "./harness.ts";
import { startHarness, runInParallel } from "./common.ts";
import { generatePage, renderPage, shrinkCandidates } from "./generator.ts";
import type { Harness, Fixture } from "./harness.ts";
import type { Page } from "./generator.ts";

const TABS = 6;
// shrinking a failing page takes one round trip per removal tried, bounded per page
const SHRINK_BUDGET_MS = 90_000;

// The value of a `--name=value` argument, or the fallback.
function argument(name: string, fallback: string): string {
	const found = Deno.args.find(item => item.startsWith("--" + name + "="));
	return found ? found.substring(name.length + 3) : fallback;
}

// the capture options the pages take in turn by seed, each with the name a FAIL line gives it
const CONFIGS = [{ name: "the defaults", options: DEFAULT_OPTIONS }, { name: "every pass on", options: ALL_PASSES_OPTIONS }];

// The capture options of a seed's pages, a shrunk page keeping those of the page it came from.
function configOf(seed: number): { name: string, options: Record<string, unknown> } {
	return CONFIGS[seed % CONFIGS.length];
}

function fixtureOf(page: Page): Fixture {
	const { html, files } = renderPage(page);
	return { name: "seed " + page.seed, html, files };
}

// Whether the page still fails the round trip: a difference the browser measured, not an error
// the capture threw, which is a different finding, nor a page too unstable to measure.
async function fails(harness: Harness, page: Page): Promise<boolean> {
	try {
		return (await harness.roundTrip(fixtureOf(page), configOf(page.seed).options)).differences.length > 0;
	} catch {
		return false;
	}
}

// Removes parts of the page while it still fails, until no single removal keeps it failing or the
// budget is spent. Each accepted removal restarts the candidates from the smaller page.
async function shrink(harness: Harness, page: Page): Promise<Page> {
	const deadline = performance.now() + SHRINK_BUDGET_MS;
	let current = page;
	let reduced = true;
	while (reduced && performance.now() < deadline) {
		reduced = false;
		for (const candidate of shrinkCandidates(current)) {
			if (performance.now() > deadline) {
				break;
			}
			if (await fails(harness, candidate)) {
				current = candidate;
				reduced = true;
				break;
			}
		}
	}
	return current;
}

// Runs one seed and prints its line; resolves to whether it counts as passed.
async function runSeed(harness: Harness, seed: number): Promise<boolean> {
	const page = generatePage(seed);
	const config = configOf(seed);
	let result;
	try {
		result = await harness.roundTrip(fixtureOf(page), config.options);
	} catch (error) {
		console.log("FAIL seed " + seed + " with " + config.name + "\n   error: " + error.message + "\n   " + renderPage(page).html);
		return false;
	}
	if (result.unstable) {
		console.log("UNSTABLE seed " + seed + ": the page went on changing while it was saved");
		return true;
	}
	if (!result.differences.length) {
		console.log("PASS seed " + seed);
		return true;
	}
	const smallest = await shrink(harness, page);
	const { html, files } = renderPage(smallest);
	const final = await harness.roundTrip(fixtureOf(smallest), config.options, { keepPages: true });
	const blamed = await harness.blame(fixtureOf(smallest), config.options);
	const lines = [
		html,
		...Object.entries(files).map(([name, text]) => name + ": " + text),
		formatDifferences(final.differences),
		"blamed: " + (blamed.length ? blamed.join(", ") : "no single pass"),
		"pages: " + final.artifacts
	];
	console.log("FAIL seed " + seed + " with " + config.name + "\n" + lines.join("\n").split("\n").map(line => "   " + line).join("\n"));
	return false;
}

const firstSeed = Number(argument("seed", "1"));
const count = Number(argument("count", "150"));
const harness = await startHarness(TABS);
const started = performance.now();
let failed = 0;
try {
	const seeds = Array.from({ length: count }, (_, index) => firstSeed + index);
	const passed = await runInParallel(seeds, TABS, seed => runSeed(harness, seed));
	failed = passed.filter(ok => !ok).length;
} finally {
	await harness.close();
}
console.log(count + " pages from seed " + firstSeed + " in " + Math.round((performance.now() - started) / 1000) + " s");
if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

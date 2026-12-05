// Runs every suite under test/, so that adding one means adding a file rather than editing a chain
// of shell commands. Two failure modes are worth naming, because this exists to remove the first
// without introducing the second: a suite nobody added to a hand-written list is never run and
// nobody notices, and a runner that takes every file it finds runs a scratch file that was never a
// test — single-file-tests did exactly that inside a release gate. So the files that are NOT suites
// are named below and anything else in these directories is run, which fails loudly rather than
// quietly. Keep this list in step when a helper or a tool is added.
//
// Unlike the chain it replaces, one red suite no longer hides the nineteen behind it: everything
// runs, and the summary says what failed.
//
//   deno run --allow-read --allow-run test/run.ts            every suite
//   deno run --allow-read --allow-run test/run.ts cap font   suites whose path matches an argument
//   deno run --allow-read --allow-run test/run.ts --verbose  with the output of the suites that pass

const SUITE_DIRECTORIES = ["sfz-harness", "capture", "cascade"];
const NOT_SUITES = [
	"sfz-harness/bare-globals.ts",
	"sfz-harness/common.ts",
	"sfz-harness/dom-stub.ts",
	"sfz-harness/gen-e2e-page.ts",
	"sfz-harness/search-triggers.ts",
	"sfz-harness/smoke.ts",
	"capture/common.ts",
	"capture/dom.ts",
	"cascade/chrome.ts",
	"cascade/common.ts",
	"cascade/generator.ts",
	"cascade/harness.ts",
	"cascade/page-entry.ts",
	"cascade/probe.ts",
	"cascade/server.ts"
];
// The cascade suites drive a headless Chrome: they start it and `deno bundle`, listen on the
// loopback interface for it, and write the pages of a failing case to a temporary directory.
const EXTRA_PERMISSIONS = { cascade: ["--allow-run", "--allow-net=127.0.0.1", "--allow-write"] };

const verbose = Deno.args.includes("--verbose");
const filters = Deno.args.filter(argument => !argument.startsWith("--"));
const suites = await findSuites();
const selected = filters.length ? suites.filter(suite => filters.some(filter => suite.includes(filter))) : suites;

if (!selected.length) {
	console.log(filters.length ? `no suite matches ${filters.join(", ")}` : "no suite found");
	Deno.exit(1);
}

let checksPassed = 0, checksFailed = 0;
const failures = [];
const skippedSuites = [];
for (const suite of selected) {
	if (suite.endsWith(".js")) {
		// a suite or a helper, which only an upstream merge brings in JavaScript; either way it is
		// converted rather than run, since a helper would pass as a suite with no checks
		failures.push(suite);
		console.log(`FAIL ${suite} (JavaScript, from upstream? convert it to TypeScript)`);
		continue;
	}
	const result = await runSuite(suite);
	checksPassed += result.passed;
	checksFailed += result.failed;
	if (result.ok && result.skipped) {
		// a suite that has nothing to run here, such as one needing a browser or a corpus this
		// machine lacks, says so on one line, which is reported rather than counted as a pass
		skippedSuites.push(suite);
		console.log(`SKIP ${suite} (${result.skipped})`);
	} else if (result.ok) {
		console.log(`PASS ${suite}${result.passed ? ` (${result.passed} checks)` : ""}`);
		if (verbose) {
			console.log(indent(result.output));
		}
	} else {
		failures.push(suite);
		console.log(`FAIL ${suite}${result.failed ? ` (${result.failed} of ${result.passed + result.failed} checks)` : ` (exit ${result.code})`}`);
		// a suite that fails a check has already said which one; a suite that crashed has not, and
		// its output is the only thing that explains the exit code
		console.log(indent(result.failed ? result.failedLines : result.output));
	}
}

const skipped = NOT_SUITES.length;
console.log(`\n${selected.length} suites, ${checksPassed + checksFailed} checks, ${skipped} files skipped as tools or helpers${skippedSuites.length ? `, ${skippedSuites.length} suites skipped: ${skippedSuites.join(", ")}` : ""}`);
if (failures.length) {
	console.log(`FAILED: ${failures.join(", ")}`);
	Deno.exit(1);
}
console.log("all suites passed");

async function findSuites(): Promise<string[]> {
	const found = [];
	for (const directory of SUITE_DIRECTORIES) {
		const names: string[] = [];
		for await (const entry of Deno.readDir(new URL(directory + "/", import.meta.url))) {
			// a .js file is listed too, so that one merged from upstream fails loudly rather than being skipped
			if (entry.isFile && /\.[jt]s$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
				names.push(entry.name);
			}
		}
		names.sort();
		for (const name of names) {
			const path = directory + "/" + name;
			if (!NOT_SUITES.includes(path)) {
				found.push(path);
			}
		}
	}
	return found;
}

async function runSuite(suite: string): Promise<{ code: number, ok: boolean, output: string, failedLines: string, passed: number, failed: number, skipped: string }> {
	const command = new Deno.Command(Deno.execPath(), {
		// --allow-env is for happy-dom, which pulls ws, whose buffer-util.js reads process.env at
		// module scope, and for the settings css-generated-stylesheets.ts reads; widen no further than
		// this, except for the directories named in EXTRA_PERMISSIONS.
		// The suite is given as a file URL: the pathname of a URL is not a path on Windows ("/C:/...").
		args: ["run", "--allow-read", "--allow-env", ...(EXTRA_PERMISSIONS[suite.split("/")[0]] || []), new URL(suite, import.meta.url).href],
		stdout: "piped",
		stderr: "piped"
	});
	const { code, stdout, stderr } = await command.output();
	const decoder = new TextDecoder();
	const output = (decoder.decode(stdout) + decoder.decode(stderr)).trimEnd();
	// the space matters: a suite ends on a bare "FAILED" line, which is a verdict and not a check
	const lines = output.split("\n");
	const failedLines = lines.filter(line => line.startsWith("FAIL ")).join("\n");
	const skipLine = lines.find(line => line.startsWith("SKIP "));
	return {
		code,
		ok: code === 0,
		output,
		failedLines,
		passed: lines.filter(line => line.startsWith("PASS ")).length,
		failed: lines.filter(line => line.startsWith("FAIL ")).length,
		skipped: skipLine ? skipLine.substring(5) : ""
	};
}

function indent(text: string): string {
	return text.split("\n").map(line => "  " + line).join("\n");
}

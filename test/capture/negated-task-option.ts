// Model-output: Claude Opus 5.5
// A task of the runner can name an option it depends on, and `!name` when it runs only with the
// option off. executeTask looked `!removeFrames` up with the `!` still in the name, which no option
// has, so resolveFrameURLs and processFrames ran even when removeFrames was on. Nothing showed in the
// saved page, because removeFrames runs first and leaves them no frame to find, so the suite wraps
// the two methods of the processor once the runner exists, which is by its first progress event.
import { createProcessor, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const FRAME_TASKS = ["processFrames", "resolveFrameURLs"];

let failed = false;

{
	const tasksRun = await runFrameTasks(true);
	check("with removeFrames on, the frame tasks do not run", tasksRun.join(","), "");
}
{
	const tasksRun = await runFrameTasks(false);
	check("control: with removeFrames off, they run", tasksRun.toSorted().join(","), FRAME_TASKS.join(","));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

/**
 * @param removeFrames the value of the option
 * @returns the names of the frame tasks the capture ran
 */
async function runFrameTasks(removeFrames: boolean): Promise<string[]> {
	const tasksRun = [];
	const content = html("<iframe src=\"frame.html\"></iframe>");
	const processor = createProcessor({}, {
		url: PAGE_URL,
		content,
		removeFrames,
		onprogress: () => {
			const pageProcessor = processor.runner.processor;
			FRAME_TASKS.forEach(task => {
				if (!Object.prototype.hasOwnProperty.call(pageProcessor, task)) {
					const method = pageProcessor[task];
					pageProcessor[task] = function () {
						tasksRun.push(task);
						return method.apply(this, arguments);
					};
				}
			});
		}
	});
	await processor.run();
	return tasksRun;
}

function check(label: string, actual: any, expected: any): void {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

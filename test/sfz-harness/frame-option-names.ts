// A frame of another origin is sent the capture's options cut down to FRAME_OPTION_NAMES, in
// processors/frame-tree/content/content-frame-tree.ts, so that it is not handed the credentials
// of the extension's settings. An option the frame reads but the list omits is undefined in every
// frame: removeUnusedGlyphs came after the list, and frames collected no drawn characters for it
// unless removeUnusedFonts was on. This reads the names preProcessDoc and the functions after it
// in core/helper.ts read, and those the frame tree and the lazy loader read, and checks that each
// is sent to the frames.

// the names read there that are not settings: fixInvalidNesting's own arguments
const NOT_SETTINGS = new Set(["mergeCopies", "recreateOnly", "rootElement"]);
// the settings of a selection, which a frame is not sent: core saves a frame whole, so the frame
// collects the fonts of all its elements
const NOT_SENT = new Set(["selected", "selectedElementsSelector"]);

let failed = false;

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

const read = (path: string) => Deno.readTextFile(new URL(path, import.meta.url));
const helperSource = await read("../../core/helper.ts");
const frameTreeSource = await read("../../processors/frame-tree/content/content-frame-tree.ts");
const lazyLoaderSource = await read("../../processors/lazy/content/content-lazy-loader.ts");
const preProcessSource = helperSource.substring(helperSource.indexOf("\nfunction preProcessDoc("), helperSource.indexOf("\nfunction postProcessDoc("));
const listSource = frameTreeSource.substring(frameTreeSource.indexOf("const FRAME_OPTION_NAMES"), frameTreeSource.indexOf("];", frameTreeSource.indexOf("const FRAME_OPTION_NAMES")));

const sentNames = new Set([...listSource.matchAll(/"([A-Za-z]+)"/g)].map(match => match[1]));
const readNames = [...new Set([preProcessSource, frameTreeSource, lazyLoaderSource].flatMap(source => [...source.matchAll(/options\.([A-Za-z0-9_]+)/g)].map(match => match[1])))].toSorted();

check("the list is found", sentNames.size > 10, true);
check("preProcessDoc is found", preProcessSource.length > 1000, true);
check("every option a frame reads is sent to it", readNames.filter(name => !sentNames.has(name) && !NOT_SETTINGS.has(name) && !NOT_SENT.has(name)).join(", "), "");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

// Model-output: Claude Opus 5.5
// With removeHiddenElements, the frame tree marks the frames that show nothing and leaves them out,
// and the capture saves them empty. preProcessDoc keeps some hidden content all the same, since the
// saved page can still show it: the content of a details element, and a popover or a dialog a button
// of the page opens. A frame in there was kept, and saved empty, so the reader who opened it found
// nothing; it is now walked like a frame on display. happy-dom lays every box out at no size, so
// every frame here is one that shows nothing, and the control, in a plain hidden div, is marked.
import { createWindow } from "./dom.ts";

const { document } = createWindow("https://example.com/page.html");
const { HIDDEN_FRAME_ATTRIBUTE_NAME } = await import("../../core/helper.ts");

document.body.innerHTML = `
	<details><summary>more</summary><iframe id="details"></iframe></details>
	<button popovertarget="popover">open</button><div id="popover" popover><iframe id="popover-frame"></iframe></div>
	<div id="orphan" popover><iframe id="orphan-frame"></iframe></div>
	<div style="display: none"><iframe id="hidden"></iframe></div>
`;
// the frame tree reads these as it is evaluated, and takes itself for the top window when window is
// top; the top window answers itself through top.singlefile, which the bundled library defines
Object.assign(globalThis, { top: globalThis, document, window: globalThis });
const frameTree = await import("../../processors/frame-tree/content/content-frame-tree.ts");
globalThis.singlefile = { processors: { frameTree } };

let failed = false;

await frameTree.getAsync({ removeHiddenElements: true });
check("a frame in a details element is walked", marked("details"), false);
check("a frame in a popover a button opens is walked", marked("popover-frame"), false);
check("a frame in a popover nothing opens is left out", marked("orphan-frame"), true);
check("control: a frame in a hidden element is left out", marked("hidden"), true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
Deno.exit(0);

function marked(id: string): boolean {
	return document.getElementById(id).hasAttribute(HIDDEN_FRAME_ATTRIBUTE_NAME);
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

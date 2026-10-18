// Model-output: Claude Opus 5.5
// With removeHiddenElements, an image the page lays out at no size is saved blank. An image that is
// still loading has no size yet either, a lazy image the page has just given its source among them,
// and it was saved blank too; its size is now read only once it is complete. Laid out here at no
// size, as happy-dom lays out everything, the image that is complete is the control.
import { createWindow } from "./dom.ts";
import { capture } from "./common.ts";

const singleFile = await import("../../single-file.ts");
const { helper } = singleFile;

const PAGE_URL = "https://example.com/page.html";
const PNG = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

let failed = false;

const { window, document } = createWindow(PAGE_URL);
document.body.innerHTML = "<img id=\"loading\" src=\"loading.png\"><img id=\"complete\" src=\"complete.png\">";
Object.defineProperty(document.getElementById("loading"), "complete", { value: false });
const { images } = helper.preProcessDoc(document, window, { removeHiddenElements: true });
check("an image still loading gets no size", images[0].size, undefined);
check("an image that is complete gets its size", Boolean(images[1].size), true);

const content = helper.serialize(document);
const page = await capture({
	[PAGE_URL]: { body: content },
	"https://example.com/loading.png": { body: PNG, contentType: "image/png" },
	"https://example.com/complete.png": { body: PNG, contentType: "image/png" }
}, { url: PAGE_URL, content, images, removeHiddenElements: true });
check("so it is saved", /<img id="?loading"? src="?data:image\/png;base64,/.test(page), true);
check("while an image of no size is saved blank", /<img id="?complete"? src="?data:,/.test(page), true);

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

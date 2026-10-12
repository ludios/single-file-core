// Model-output: Claude Fable 5.1
// A url() the page repeats is embedded in full at every use: in stylesheet rules, in a descriptor,
// in style attributes and in <img> elements. Upstream shares a repeated stylesheet url() through a
// --sf-img-N custom property on :root when groupDuplicateImages is on, which stops `[style*="url("]`
// selectors from matching and lets a declaration the browser would reject at parse time win once it
// holds a var(), and it once drew a repeated <img> as a background over a transparent placeholder.
// This fork repeats the string. The capture is given upstream's option and the live-page measurement
// its <img> rewrite needed, which is what makes this suite notice a merge bringing either back.
import { capture, html, helper } from "./common.ts";
import type { CaptureOptions, ImageInfo } from "../../core/types.ts";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_URL = "https://example.com/i.png";
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]);
const IMAGE_DATA_URI = "data:image/png;base64,iVBORw0KGgoBAQEB";
// upstream's live-page measurement, which the fork's record no longer has; the type is told so
const IMAGE_DATA = { replaceable: true, size: { pxWidth: 1, pxHeight: 1 } } as ImageInfo & { replaceable: boolean };
const IMG_ELEMENTS = [0, 1].map(index => "<img src=\"i.png\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"" + index + "\">").join("");
const PAGE = html(
	"<div class=\"a\"></div><div class=\"b\"></div><p style=\"background:url(i.png)\"></p><p style=\"background:url(i.png)\"></p>" + IMG_ELEMENTS,
	"<style>.a{background:url(i.png)}.b{background:url(i.png)}@property --p{syntax:\"*\";inherits:false;initial-value:url(i.png)}</style>");

let failed = false;

const content = await capture({
	[PAGE_URL]: { body: PAGE },
	[IMAGE_URL]: { body: IMAGE, contentType: "image/png" }
}, { url: PAGE_URL, content: PAGE, images: [IMAGE_DATA, IMAGE_DATA], ...({ groupDuplicateImages: true, maxSizeDuplicateImages: 512 * 1024 } as CaptureOptions) });
check("every use embeds the image", content.split(IMAGE_DATA_URI).length - 1, 7);
check("none goes through a custom property", content.includes("--sf-"), false);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
import "./dom.ts";

// A `url()` the styles repeat is saved as one `--sf-img-N` variable in a `:root` rule, and the
// rule listed the variables in the order their fetches completed: the map holding them is filled
// from the callbacks of the batch, which resolve as the network answers. Two captures of the same
// page could therefore differ in bytes, and in hash, with identical content. The rule now lists the
// variables by their resource index, which is the order the batch assigned.
//
// Also the two places the grouping stops at: an <img> keeps its own src, since a background in
// its place is no image to a right-click or to Dark Reader, and a descriptor keeps its url(),
// since it takes no var().
import { capture, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const SLOW_IMAGE_URL = "https://example.com/slow.png";
const FAST_IMAGE_URL = "https://example.com/fast.png";
const SLOW_IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]);
const FAST_IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 2, 2, 2, 2]);
const SLOW_IMAGE_DATA_URI = "data:image/png;base64,iVBORw0KGgoBAQEB";
const DELAY = 300;
// each image is the background of two rules, which is what makes it one the option groups
const RULES = [SLOW_IMAGE_URL, SLOW_IMAGE_URL, FAST_IMAGE_URL, FAST_IMAGE_URL]
	.map((url, index) => ".c" + index + "{background:url(" + url + ")}").join("");
const PROPERTY_RULE = "@property --p{syntax:\"*\";inherits:false;initial-value:url(" + SLOW_IMAGE_URL + ")}";
const PAGE = html("<img src=\"" + SLOW_IMAGE_URL + "\"><img src=\"" + SLOW_IMAGE_URL + "\">", "<style>" + RULES + PROPERTY_RULE + "</style>");

let failed = false;

const content = await capture({
	[PAGE_URL]: { body: PAGE },
	[SLOW_IMAGE_URL]: { body: SLOW_IMAGE, contentType: "image/png", delay: DELAY },
	[FAST_IMAGE_URL]: { body: FAST_IMAGE, contentType: "image/png" }
}, { url: PAGE_URL, content: PAGE, groupDuplicateImages: true });
const rule = content.match(/:root\{([^}]*)\}/);
check("the images are grouped into variables", Boolean(rule), true);
const indexes = rule ? Array.from(rule[1].matchAll(/--sf-img-(\d+):/g)).map(match => Number(match[1])) : [];
check("two variables, one per image", indexes.length, 2);
check("each rule draws its background through a variable", content.match(/var\(--sf-img-\d+\)/g)?.length, 4);
check("listed by resource index, not by completion order", indexes.slice().sort((first, second) => first - second), indexes);
check("the slow image, first in the document, comes first", rule && rule[1].indexOf("iVBORw0KGgoBAQEB") < rule[1].indexOf("iVBORw0KGgoCAgIC"), true);
check("the img elements keep their own data URI", (content.match(new RegExp("<img src=\"" + SLOW_IMAGE_DATA_URI + "\"", "g")) || []).length, 2);
check("the descriptor keeps its url()", content.includes("initial-value:url(" + SLOW_IMAGE_DATA_URI + ")"), true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label: string, actual: any, expected: any): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

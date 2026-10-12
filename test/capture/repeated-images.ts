// Model-output: Claude Fable 5.1
import "./dom.ts";

// A url() the page repeats is embedded in full at every use: in stylesheet rules, in style
// attributes and in <img> elements. Upstream shares a repeated stylesheet url() through a
// --sf-img-N custom property on :root instead, which stops `[style*="url("]` selectors from
// matching and lets a declaration the browser would reject at parse time win once it holds a
// var(); this fork repeats the string, and this suite is what notices a merge bringing the
// variable back.
import { capture, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_URL = "https://example.com/i.png";
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]);
const IMAGE_DATA_URI = "data:image/png;base64,iVBORw0KGgoBAQEB";
const PAGE = html(
	"<div class=\"a\"></div><div class=\"b\"></div><p style=\"background:url(i.png)\"></p><p style=\"background:url(i.png)\"></p><img src=\"i.png\"><img src=\"i.png\">",
	"<style>.a{background:url(i.png)}.b{background:url(i.png)}</style>");

let failed = false;

const content = await capture({
	[PAGE_URL]: { body: PAGE },
	[IMAGE_URL]: { body: IMAGE, contentType: "image/png" }
}, { url: PAGE_URL, content: PAGE });
check("every use embeds the image", content.split(IMAGE_DATA_URI).length - 1, 6);
check("none goes through a custom property", content.includes("--sf-"), false);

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

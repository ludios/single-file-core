// Model-output: Claude Fable 5.1
// Model-output: Claude Opus 5.5
// A custom property's computed value is its text as written, only the whitespace around it trimmed,
// and a style() container query compares that text: `--x: a   b` does not match `style(--x: a b)`.
// The stylesheets used to be parsed with css-tree's parseCustomProperty option, whose regenerated
// value collapses the whitespace inside, so the saved page answered such a query the other way. A
// custom property now keeps its text, in a stylesheet, a style() query and a style attribute; one
// holding a url() is still parsed, so that the image is embedded, and so is a var() fallback. Both
// helpers parse the stylesheets, so each case runs in a saved page and in an archive.
import { capture, captureArchive, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_URL = "https://example.com/i.png";
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const IMAGE_DATA_URI = "data:image/png;base64,iVBORw0KGgoBAgME";
const IMAGE_ARCHIVE_PATH = "images/0.png";
const CSS = ".c{--x: a   b ;--e: ;--bg: url(i.png) no-repeat;background-image:var(--none, url(i.png))}@container style(--x: a   b){p{color:green}}";
const PAGE = html("<div class=\"c\" style=\"--y: c   d\"><p>t</p></div>", "<style>" + CSS + "</style>");
const RESOURCES = { [PAGE_URL]: { body: PAGE }, [IMAGE_URL]: { body: IMAGE, contentType: "image/png" } };

let failed = false;

for (const [name, content, imageURL] of [
	["saved page", await capture(RESOURCES, { url: PAGE_URL, content: PAGE }), IMAGE_DATA_URI],
	["archive", (await captureArchive(RESOURCES, { url: PAGE_URL, content: PAGE })).content, IMAGE_ARCHIVE_PATH]
]) {
	check(name + ": a custom property keeps its spaces, not the ones around it", content.includes("--x:a   b;"), true);
	check(name + ": a style() query keeps its spaces", content.includes("@container style(--x:a   b)"), true);
	check(name + ": a style attribute keeps its spaces", content.includes("style=\"--y:c   d\""), true);
	check(name + ": an empty custom property stays one space", content.includes("--e: ;"), true);
	check(name + ": an image in a custom property is embedded", content.includes("--bg:url(" + imageURL + ")"), true);
	check(name + ": an image in a var() fallback is embedded", content.includes("var(--none,url(" + imageURL + "))"), true);
}

// the value is compared as its tokens where a family name is looked up, as the live page compares it
const FONT_URL = "https://example.com/f.woff2";
const FONT_CSS = "@font-face{font-family:\"T\";src:url(f.woff2) format(\"woff2\")}.c{--f:\"T\" /* main */, serif}.c p{font-family:var(--f)}";
const FONT_PAGE = html("<div class=\"c\"><p>t</p></div>", "<style>" + FONT_CSS + "</style>");
const fontContent = await capture({ [PAGE_URL]: { body: FONT_PAGE }, [FONT_URL]: { body: new Uint8Array(512).fill(65), contentType: "font/woff2" } },
	{ url: PAGE_URL, content: FONT_PAGE, removeUnusedFonts: true, usedFonts: [["t", "400", "normal", "normal", "100%"]] });
check("a face named through a custom property holding a comment is kept", fontContent.includes("@font-face"), true);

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

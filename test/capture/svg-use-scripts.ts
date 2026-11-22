import "./dom.ts";

// A <use> referencing an SVG file has the file's root, or the fragment it names, inlined next to it
// (svg-use-external.ts). That happens with the page resources, after removeEmbedScripts took the
// scripts out of the page, so with blockScripts the file's scripts, event handlers and javascript:
// links came back into the saved page, where they run: the file a <use> references never runs
// scripts in the original page. They are removed again once the resources are in.
import { capture, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const ICON_URL = "https://example.com/icon.svg";
const SPRITE_URL = "https://example.com/sprite.svg";
const ICON = "<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"window.loaded=1\"><script>window.icon=1</script>" +
	"<a href=\"javascript:window.link=1\"><rect width=\"9\" height=\"9\" onclick=\"window.clicked=1\"/></a></svg>";
const SPRITE = "<svg xmlns=\"http://www.w3.org/2000/svg\"><symbol id=\"s\"><script>window.sprite=1</script><circle r=\"5\" onmouseover=\"window.hovered=1\"/></symbol></svg>";
const PAGE = html("<svg id=\"whole\"><use href=\"" + ICON_URL + "\"/></svg><svg id=\"fragment\"><use href=\"" + SPRITE_URL + "#s\"/></svg>");
const RESOURCES = {
	[PAGE_URL]: { body: PAGE },
	[ICON_URL]: { body: ICON, contentType: "image/svg+xml" },
	[SPRITE_URL]: { body: SPRITE, contentType: "image/svg+xml" }
};

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: true });
	check("the file is still inlined", content.includes("<rect"), true);
	check("the script of an inlined file is removed", content.includes("window.icon"), false);
	check("the event handlers of an inlined file are removed", content.includes("window.loaded") || content.includes("window.clicked"), false);
	check("the javascript: link of an inlined file is disabled", content.includes("window.link"), false);
	check("the script of an inlined fragment is removed", content.includes("window.sprite"), false);
	check("the event handler of an inlined fragment is removed", content.includes("window.hovered"), false);
}

// the control: without blockScripts the file comes in whole, which is also what shows the checks
// above look at the inlined markup
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: false });
	check("control: without blockScripts the script of the file is kept", content.includes("window.icon") && content.includes("window.sprite"), true);
	check("control: without blockScripts its event handlers are kept", content.includes("window.clicked") && content.includes("window.hovered"), true);
}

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

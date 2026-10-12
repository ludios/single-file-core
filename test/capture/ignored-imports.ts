// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// An @import applies at the top of a stylesheet only, before every rule but @charset, the other
// imports and, before the first import, @layer statements: the browser drops one after a style
// rule, inside a block, or after a @layer statement that follows an import. The capture inlined, or
// archived, every @import it found, so the rules of an ignored one applied in the saved page
// (test/cascade has the pages). An ignored @import is now removed, from the page and from the
// archive, without being fetched: left in place, it would come back to life, with a URL the saved
// page does not carry, as soon as the capture removed the rule before it.
import { capture, captureArchive, html } from "./common.ts";
import type { TestResource } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const STYLE = "@import url(top.css);@layer a;@import url(after-layer.css);p{color:blue}@import url(after-rule.css);" +
	"@media screen{@import url(in-media.css);}p{@import url(in-rule.css);}";
const IMPORTED = ["top.css", "after-layer.css", "after-rule.css", "in-media.css", "in-rule.css"];

let failed = false;

for (const archive of [false, true]) {
	const mode = archive ? "archive" : "page";
	const requested: string[] = [];
	const page = html("<p class=\"top\">t</p>", "<style>" + STYLE + "</style>");
	const resources = new Map<string, TestResource>([[PAGE_URL, { body: page }]]);
	IMPORTED.forEach(name => resources.set("https://example.com/" + name, {
		body: ".top{color:red}",
		contentType: "text/css",
		onRequest: () => requested.push(name)
	}));
	const options = { url: PAGE_URL, content: page };
	let css;
	if (archive) {
		const pageData = await captureArchive(resources, options);
		css = pageData.content + pageData.resources.stylesheets.map(resource => resource.content).join("");
	} else {
		css = await capture(resources, options);
	}
	check(mode + ": only the import at the top is fetched", requested, ["top.css"]);
	check(mode + ": and the ignored ones are removed", (css.match(/@import/g) || []).length, archive ? 1 : 0);
	check(mode + ": the rules after them stay", css.includes("p{color:blue}"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const ok = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((ok ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	failed ||= !ok;
}

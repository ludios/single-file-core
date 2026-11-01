// Model-output: Claude Opus 5.5
// #2036: a site that escapes its title twice ships "&amp;" as text, and the browser decodes it only
// once, so the filename got "&amp;" and "&#8217;" verbatim. The page-text variables now decode the
// HTML character references a second time; the URL, bookmark and option variables are left alone,
// an ampersand there is structural. Decoding a clean title changes nothing.

import "./bare-globals.ts";
import { Window } from "npm:happy-dom@20.14.5";
import type { PageInfo } from "../../core/types.ts";
const { formatFilename } = await import("../../modules/template-formatter.ts");

let failed = false;

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

async function format(filenameTemplate: string, info: Partial<PageInfo> = {}): Promise<string> {
	return (await formatFilename("", null, {
		url: "https://example.com/a&amp;b?q=x&amp;y",
		title: "Tom &amp; Jerry &#8217;s &lt;best&gt; &quot;hits&quot; &#x1F600; &nbsp;end &unknown; & plain",
		info: Object.assign({ heading: "Fish &amp; Chips", description: "Rock &amp; Roll", author: "A &amp; B", creator: "C &amp; D", publisher: "E &amp; F", lang: "en" }, info),
		filenameTemplate,
		filenameReplacementCharacter: "_",
		filenameReplacedCharacters: [],
		filenameReplacementCharacters: [],
		backgroundSave: true,
		filenameMaxLengthUnit: "chars",
		filenameMaxLength: 1024
	})).replace(/\.html$/, "");
}

check("page-title decodes named, numeric and hex references", await format("{page-title}.{filename-extension}"), "Tom & Jerry ’s <best> \"hits\" \u{1F600} end &unknown; & plain");
check("page-heading", await format("{page-heading}.{filename-extension}"), "Fish & Chips");
check("page-description", await format("{page-description}.{filename-extension}"), "Rock & Roll");
check("page-author", await format("{page-author}.{filename-extension}"), "A & B");
check("page-creator", await format("{page-creator}.{filename-extension}"), "C & D");
check("page-publisher", await format("{page-publisher}.{filename-extension}"), "E & F");
check("a clean title is unchanged", await format("{page-title}.{filename-extension}", {}) == await format("{page-title}.{filename-extension}"), true);
check("url-pathname keeps its ampersands", await format("{url-pathname}.{filename-extension}"), "a&amp;b");
check("url-search keeps its ampersands", await format("{url-search}.{filename-extension}"), "q=x&amp;y");
check("an empty value stays empty", await format("%if-empty<{page-heading}|fallback>.{filename-extension}", { heading: "" }), "fallback");

// A reference to no character, a surrogate or zero is U+FFFD, as the HTML parser reads it; the code
// point went to String.fromCodePoint as it was, which threw for the first, and the filename with it.
check("a reference to no character is U+FFFD", await format("{page-author}.{filename-extension}", { author: "a&#x110000;b&#99999999999;c&#xD800;d&#0;e" }), "a\uFFFDb\uFFFDc\uFFFDd\uFFFDe");

// A browser decodes with its DOMParser, which needs no table and no replace(). The test before it,
// on a global expression, left its lastIndex past the references of the first variable, so in a
// template naming two, the second was searched from there and kept its references.
Object.assign(globalThis, { DOMParser: new Window().DOMParser });
check("with a DOMParser, every variable of a template is decoded", await format("{page-author} {page-creator}.{filename-extension}"), "A & B C & D");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
} else {
	console.log("PASSED");
}

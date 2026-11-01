// Model-output: Claude Opus 5.5
// How a filename template shapes the text it is given. A run of whitespace in a title ends up as a
// single space in the filename, once the invalid characters are replaced: with the default tables, a
// tab or a newline is a control character, replaced first, and the spaces left around it are then one
// space, as are a no-break space and an em space. %titlecase<> upper-cases the first letter of each
// word and leaves the other letters as they are: a word starts after anything but a letter, a digit
// or an apostrophe, so "d'été" and "2nd" stay one word each.

import "./bare-globals.ts";
const { evalTemplate, formatFilename } = await import("../../modules/template-formatter.ts");

const PAGE_URL = "https://example.com/page";

let failed = false;

check("a run of whitespace becomes one space", await format("{page-title}", "a \u00A0\u2003  b"), "a b");
check("after a tab or a newline is replaced", await format("{page-title}", "a \t\n  b"), "a _ b");
check("and a lone space is kept", await format("{page-title}", "a b"), "a b");
check("%titlecase<> upper-cases the first letter of each word", await evalTemplate("%titlecase<{page-title}>", { url: PAGE_URL, title: "the cat-and-dog show" }, "", null), "The Cat-And-Dog Show");
check("and leaves the other letters", await evalTemplate("%titlecase<{page-title}>", { url: PAGE_URL, title: "iPhone and HTML" }, "", null), "IPhone And HTML");
check("an apostrophe or a digit does not start a word", await evalTemplate("%titlecase<{page-title}>", { url: PAGE_URL, title: "l'été d’un 2nd élève" }, "", null), "L'été D’un 2nd Élève");

console.log(failed ? "\nsome checks FAILED" : "\nall checks passed");
Deno.exit(failed ? 1 : 0);

async function format(filenameTemplate: string, title: string): Promise<string> {
	return formatFilename("", null, {
		url: PAGE_URL,
		title,
		filenameTemplate,
		filenameReplacementCharacter: "_",
		backgroundSave: true,
		filenameMaxLengthUnit: "bytes",
		filenameMaxLength: 192
	});
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

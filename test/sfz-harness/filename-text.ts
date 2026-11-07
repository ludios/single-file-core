// How a filename template shapes the text it is given. The invalid characters of a title are
// replaced first: with the default tables, a tab or a newline is a control character, so a run of
// them is one "_". Each whitespace character left then ends up as a space, and a run keeps its length
// (#2042 undid the collapse of 3ea174d), a no-break space and an em space included. %titlecase<>
// upper-cases the first letter of each word and leaves the other letters as they are: a word starts
// after anything but a letter, a digit or an apostrophe, so "d'été" and "2nd" stay one word each.

import "./bare-globals.ts";
const { evalTemplate, formatFilename } = await import("../../modules/template-formatter.ts");

const PAGE_URL = "https://example.com/page";

let failed = false;

check("each whitespace character becomes a space", await format("{page-title}", "a \u00A0\u2003  b"), "a     b");
check("after a tab or a newline is replaced", await format("{page-title}", "a \t\n  b"), "a _  b");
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

// {url-last-segment} is the last segment of the path that is not empty, without its extension, or the
// hostname when the path has none. getLastSegment had a block meant to strip the extension, left
// over from before the stripping that followed the hostname fallback: it ran only when the segment
// was missing and then called match() on null, so a URL whose href ends with two slashes threw
// instead of falling back to the hostname. The controls pin the other readings, including a segment
// with no dot, which that block would have replaced by the hostname had its condition been inverted.

import "./bare-globals.ts";
const { evalTemplate } = await import("../../modules/template-formatter.ts");

let failed = false;

await checkLastSegment("a path ending with two slashes falls back to the hostname", "https://example.com//", "example.com");
await checkLastSegment("a deeper path ending with two slashes gives its last folder", "https://example.com/a//", "a");
await checkLastSegment("a URL with neither a segment nor a hostname gives nothing", "file:///", "");
await checkLastSegment("control: the last segment loses its extension", "https://example.com/a/b.html", "b");
await checkLastSegment("control: a segment with no dot is kept", "https://example.com/articles/my-post", "my-post");
await checkLastSegment("control: a path ending with a slash gives its last folder", "https://example.com/dir/", "dir");
await checkLastSegment("control: the root gives the hostname", "https://example.com/", "example.com");

console.log(failed ? "\nsome checks FAILED" : "\nall checks passed");
Deno.exit(failed ? 1 : 0);

/**
 * @param label what the check is about
 * @param url the URL of the saved page
 * @param expected what {url-last-segment} should give for it
 */
async function checkLastSegment(label: string, url: string, expected: string): Promise<void> {
	let actual;
	try {
		actual = await evalTemplate("{url-last-segment}", { url, filenameReplacementCharacter: "_" }, "", null);
	} catch (error) {
		actual = "throws " + error.message;
	}
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}

// Model-output: Claude Fable 5.1
import { capture, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const SCRIPT_URL = "https://example.com/script.js";
const ASYNC_SCRIPT_MARKER = "data-single-file-async-script";
const ASYNC_ATTRIBUTE = /<script[^>]*\sasync[\s=>]/;

let failed = false;

// preProcessDoc marks a script whose async property is on without the attribute, which is how a
// script inserted by another script runs; the saved page keeps it async through the attribute.
{
	const page = html(`<script src="${SCRIPT_URL}" ${ASYNC_SCRIPT_MARKER}=""></script>`);
	const content = await capture({
		[PAGE_URL]: { body: page },
		[SCRIPT_URL]: { body: "x()", contentType: "text/javascript" }
	}, { url: PAGE_URL, content: page });
	check("a marked script is saved async", ASYNC_ATTRIBUTE.test(content), true);
	check("and the marker is removed", content.includes(ASYNC_SCRIPT_MARKER), false);
}

{
	const page = html(`<script src="${SCRIPT_URL}"></script>`);
	const content = await capture({
		[PAGE_URL]: { body: page },
		[SCRIPT_URL]: { body: "x()", contentType: "text/javascript" }
	}, { url: PAGE_URL, content: page });
	check("an unmarked script is not made async", ASYNC_ATTRIBUTE.test(content), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label: string, actual: boolean, expected: boolean): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}

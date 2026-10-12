// Model-output: Claude Opus 5.5
// getAsync in processors/frame-tree/content/content-frame-tree.ts returns a promise that is resolved
// once every frame has answered. It started the walk over the frames without handling its promise,
// so an exception in the walk was reported as an unhandled rejection and getAsync never settled:
// getPageData waited for ever, and its caller never got an error.
//
// The page that throws is a real one. Chrome renders an XML document that has a CSS stylesheet
// (<?xml-stylesheet type="text/css"?>) as it is, so its root is an Element with no dataset, and the
// walk reads documentElement.dataset.requestedFrameId. Measured in Chrome 155 with the bundled
// library: on such a page getPageData was still pending after 8 s, and with the fix it rejects with
// that TypeError. An XML document with no stylesheet is not affected, because Chrome's tree viewer
// builds an HTML document to display it.
//
// The module keeps the document it was evaluated with, so the control runs first and the root is
// then swapped for an element like that one, rather than a second document being loaded.
import { Window } from "npm:happy-dom@20.14.5";

const window = new Window();
const document = window.document;
document.write("<!DOCTYPE html><html><head></head><body><p>no frames</p></body></html>");
// the frame tree reads these as it is evaluated, and takes itself for the top window when window is
// top. The top window answers itself through top.singlefile, which the bundled library defines.
Object.assign(globalThis, { window: globalThis, top: globalThis, document, Document: window.Document, Element: window.Element, DOMParser: window.DOMParser });
const frameTree = await import("../../processors/frame-tree/content/content-frame-tree.ts");
globalThis.singlefile = { processors: { frameTree } };

// how long a walk over a page with no frames may take before it counts as never settling
const SETTLE_TIMEOUT = 2000;

let failed = false;

// an unhandled rejection stops the Deno process rather than failing a check, and calling
// preventDefault alone would also hide an error of this suite, so it is reported as a failure
globalThis.addEventListener("unhandledrejection", event => {
	event.preventDefault();
	check("no rejection goes unhandled", String(event.reason), "none");
	Deno.exitCode = 1;
});

// the control: a page with no frames gets an empty frame list at once
{
	const { outcome, value } = await getFrames();
	check("a page with no frames resolves", outcome, "resolved");
	check("with no frame", value && value.length, 0);
	check("and the id of the session", typeof (value && value.sessionId), "string");
}

{
	// happy-dom's replaceChild inserts the new root before it removes the old one, and throws
	document.documentElement.remove();
	document.appendChild(document.createElementNS("urn:example", "note"));
	const { outcome, value } = await getFrames();
	check("a root with no dataset makes getAsync reject rather than never settle", outcome, "rejected");
	check("with the error the walk threw", value instanceof TypeError, true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
Deno.exit(0);

/**
 * @returns how getAsync settled within SETTLE_TIMEOUT ("pending" if it did not), and the value or
 *   error it settled with
 */
async function getFrames(): Promise<{ outcome: string, value?: any }> {
	let timeoutId;
	const result = await Promise.race([
		frameTree.getAsync({}).then(value => ({ outcome: "resolved", value }), error => ({ outcome: "rejected", value: error })),
		new Promise<{ outcome: string }>(resolve => timeoutId = setTimeout(() => resolve({ outcome: "pending" }), SETTLE_TIMEOUT))
	]);
	clearTimeout(timeoutId);
	// an unhandled rejection is reported once the loop has turned, so the count is only read after
	await new Promise(resolve => setTimeout(resolve, 0));
	return result;
}

function check(label: string, actual: any, expected: any): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}

// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// getAsync in processors/frame-tree/content/content-frame-tree.ts returns a promise that is resolved
// once every frame has answered. It started the walk over the frames without handling its promise,
// so an exception in the walk was reported as an unhandled rejection and getAsync never settled:
// getPageData waited for ever, and its caller never got an error. A frame below the top window had
// the same flaw on its side: when its walk threw it sent no answer, so the top window waited 10 s for
// a child, and for ever for a frame deeper down, whose parent clears its timeout on the
// acknowledgement and arms no other. Options that cannot be cloned made getAsync throw instead of
// reject, which both callers do inside a setTimeout callback, where nothing catches it.
//
// The walk threw on a real page. Chrome renders an XML document that has a CSS stylesheet
// (<?xml-stylesheet type="text/css"?>) as it is, so its root is an Element with no dataset, and the
// walk read documentElement.dataset.requestedFrameId. Measured in Chrome 155 with the bundled
// library: on such a page getPageData was still pending after 8 s, and with the fix it rejected with
// that TypeError. An XML document with no stylesheet is not affected, because Chrome's tree viewer
// builds an HTML document to display it. Upstream then guarded that read (c70a967), so such a page
// is now walked like any other, and the walk is made to throw here by a document whose
// querySelectorAll throws.
//
// The module keeps the document it was evaluated with, so the control runs first and the root is
// then swapped for an element like that one, rather than a second document being loaded. The frame
// below the top window is a second evaluation of the module, with a top window of its own.
import "./dom.ts";
import type { CaptureOptions, FrameTree } from "../../core/types.ts";

const { MESSAGE_PREFIX } = await import("../../core/helper.ts");

const INIT_REQUEST_MESSAGE = "singlefile.frameTree.initRequest";
// how long a walk over a page with no frames may take before it counts as never settling
const SETTLE_TIMEOUT = 2000;

const document = new globalThis.DOMParser().parseFromString("<p>no frames</p>", "text/html");
// the frame tree reads these as it is evaluated, and takes itself for the top window when window is
// top. The top window answers itself through top.singlefile, which the bundled library defines.
Object.assign(globalThis, { top: globalThis, document });
const frameTree = await import("../../processors/frame-tree/content/content-frame-tree.ts");
globalThis.singlefile = { processors: { frameTree } };

let failed = false;
const unhandledRejections = [];

// an unhandled rejection stops the Deno process rather than failing a check, so it is recorded
// instead. An error of this suite ends it here too, before it reaches its own exit, so the exit code
// says it failed unless the suite gets to the end.
globalThis.addEventListener("unhandledrejection", event => {
	event.preventDefault();
	unhandledRejections.push(event.reason);
	Deno.exitCode = 1;
});

// the control: a page with no frames gets an empty frame list at once
{
	const { outcome, value } = await settleGetAsync({});
	check("a page with no frames resolves", outcome, "resolved");
	check("with no frame", value && value.length, 0);
	check("and the id of the session", typeof (value && value.sessionId), "string");
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

{
	// only the options a frame reads are cloned, so the cycle is under the name of one of them
	const options: CaptureOptions = {};
	Object.assign(options, { customStylesheet: options });
	let outcome;
	try {
		outcome = (await settleGetAsync(options)).outcome;
	} catch {
		outcome = "thrown";
	}
	check("options that cannot be cloned make getAsync reject rather than throw", outcome, "rejected");
}

// happy-dom's replaceChild inserts the new root before it removes the old one, and throws
document.documentElement.remove();
document.appendChild(document.createElementNS("urn:example", "note"));

{
	const { outcome, value } = await settleGetAsync({});
	check("a root with no dataset, as an XML document has, is walked", outcome, "resolved");
	check("and has no frame", value && value.length, 0);
}

Object.assign(document, { querySelectorAll() { throw new TypeError("the walk failed"); } });

{
	const { outcome, error } = await settleGetAsync({});
	check("a walk that throws makes getAsync reject rather than never settle", outcome, "rejected");
	check("with the error the walk threw", error instanceof TypeError, true);
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

// The same walk in a frame below the top window, which a parent window asks for its content. The
// error is still thrown, to be reported in the frame, so it surfaces as the one unhandled rejection.
{
	const answers = [];
	const topWindow = { singlefile: { processors: { frameTree: { initResponse: message => answers.push(message) } } } };
	Object.assign(globalThis, { top: topWindow, stop: () => { } });
	await import(new URL("../../processors/frame-tree/content/content-frame-tree.ts?frame", import.meta.url).href);
	const request = { method: INIT_REQUEST_MESSAGE, windowId: "0.0", sessionId: "1", options: {} };
	globalThis.dispatchEvent(new globalThis.MessageEvent("message", { data: MESSAGE_PREFIX + JSON.stringify(request) }));
	await new Promise(resolve => setTimeout(resolve, 0));
	const frames = answers.length == 1 ? answers[0].frames : [];
	check("a frame whose walk throws answers", answers.length, 1);
	check("for itself, as processed with no content", JSON.stringify(frames), JSON.stringify([{ windowId: "0.0", processed: true }]));
	check("in the session it was asked for", answers.length && answers[0].sessionId, "1");
	check("and the error is still reported", unhandledRejections.length == 1 && unhandledRejections[0] instanceof TypeError, true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
Deno.exit(0);

/**
 * @param options the options passed to getAsync
 * @returns how getAsync settled within SETTLE_TIMEOUT ("pending" if it did not), and the value or
 *   error it settled with, the error apart
 */
async function settleGetAsync(options: CaptureOptions): Promise<{ outcome: string, value?: FrameTree, error?: unknown }> {
	let timeoutId;
	const result = await Promise.race([
		frameTree.getAsync(options).then(value => ({ outcome: "resolved", value }), error => ({ outcome: "rejected", error })),
		new Promise<{ outcome: string }>(resolve => timeoutId = setTimeout(() => resolve({ outcome: "pending" }), SETTLE_TIMEOUT))
	]);
	clearTimeout(timeoutId);
	// an unhandled rejection is reported once the loop has turned, so the checks wait for one turn
	await new Promise(resolve => setTimeout(resolve, 0));
	return result;
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

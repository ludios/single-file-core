// single-file-frames.ts is loaded in every frame of every page, and single-file-bootstrap.ts in every
// top window, long before anything is saved and on pages that never are. They used to observe the
// document as soon as they were evaluated, three observers per bundle, so that the listeners a call
// to document.open() removes were added back. The page-world hook now announces the calls that reopen
// the document, and the frame tree adds its listeners back after them: the one that answers a parent
// frame, which an automatic save relies on since it injects nothing, and the one a user script
// registers through. Loading the scripts creates no observer.
import "./dom.ts";
import { Window } from "npm:happy-dom@20.14.5";

const DOCUMENT_OPEN_EVENT = "single-file-document-open";
const USER_SCRIPT_INIT_EVENT = "single-file-user-script-init";

let failures = 0, mutationObservers = 0;
const addedListeners = new Map();

const window = new Window();
globalThis.document = window.document;
globalThis.MutationObserver = class {
	constructor() {
		mutationObservers++;
	}
	observe() { }
	disconnect() { }
};
const { addEventListener } = globalThis;
globalThis.addEventListener = (type, listener, options) => {
	addedListeners.set(type, (addedListeners.get(type) || 0) + 1);
	return addEventListener(type, listener, options);
};

await import("../../single-file-frames.ts");
check("loading the frame scripts creates no MutationObserver", mutationObservers === 0);
await import("../../single-file-bootstrap.ts");
check("loading the bootstrap script creates no MutationObserver", mutationObservers === 0);

{
	const messageListeners = addedListeners.get("message");
	const userScriptListeners = addedListeners.get(USER_SCRIPT_INIT_EVENT);
	globalThis.document.dispatchEvent(new window.CustomEvent(DOCUMENT_OPEN_EVENT));
	check("the frame listener is not added back while the call that reopens the document runs", addedListeners.get("message") === messageListeners);
	await new Promise(resolve => setTimeout(resolve, 0));
	check("the frame listener is added back once the document is reopened", addedListeners.get("message") === messageListeners + 1);
	check("the user script listener is added back once the document is reopened", addedListeners.get(USER_SCRIPT_INIT_EVENT) === userScriptListeners + 1);
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
Deno.exit(failures ? 1 : 0);

function check(label, condition) {
	if (!condition) {
		failures++;
	}
	console.log((condition ? "PASS" : "FAIL") + " " + label);
}

// single-file-frames.js is loaded in every frame of every page, and single-file-bootstrap.js in every
// top window, long before anything is saved and on pages that never are. They used to observe the
// document as soon as they were evaluated, three observers per bundle, so that the listeners a call
// to document.open() removes were added back. The extension's world no longer keeps any listener a
// capture depends on before the capture: the fonts and the worklets are recorded in the page world,
// and the frame scripts are injected again when a page is saved. Loading them now creates no observer.
import "./dom.js";

let failures = 0, mutationObservers = 0;

globalThis.MutationObserver = class {
	constructor() {
		mutationObservers++;
	}
	observe() { }
	disconnect() { }
};

await import("../../single-file-frames.js");
check("loading the frame scripts creates no MutationObserver", mutationObservers === 0);
await import("../../single-file-bootstrap.js");
check("loading the bootstrap script creates no MutationObserver", mutationObservers === 0);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
Deno.exit(failures ? 1 : 0);

function check(label, condition) {
	if (!condition) {
		failures++;
	}
	console.log((condition ? "PASS" : "FAIL") + " " + label);
}

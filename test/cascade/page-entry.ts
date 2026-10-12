// Model-output: Claude Fable 5.1
// Model-output: Claude Opus 5.5
// The page side of a round trip. harness.ts bundles this into one script and runs it in the page
// under test, where it exposes the same entry point the extension's content script gets.
import * as singlefile from "../../single-file.ts";

// The content script reaches a closed shadow root through chrome.dom.openOrClosedShadowRoot, an
// extension API the page lacks, so the roots are recorded as the page's scripts attach them and
// handed out through the same call. A closed root declared in markup is attached by the parser,
// which this does not see.
const shadowRoots = new WeakMap<Element, ShadowRoot>();
const elementPrototype = globalThis.Element.prototype;
// oxlint-disable-next-line typescript/unbound-method -- each call is passed on with its own this
const attachShadow = elementPrototype.attachShadow;
elementPrototype.attachShadow = function (init: ShadowRootInit): ShadowRoot {
	const shadowRoot = attachShadow.call(this, init);
	shadowRoots.set(this, shadowRoot);
	return shadowRoot;
};
const chrome = (globalThis as any).chrome ||= {};
chrome.dom = { openOrClosedShadowRoot: (element: Element) => shadowRoots.get(element) || element.shadowRoot };

(globalThis as any).singlefile = singlefile;

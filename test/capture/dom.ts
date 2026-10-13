// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// Modules read globals when they are evaluated, so every one of them has to exist before core is
// imported: core/util.ts captures DOMParser, and processors/hooks/content/content-hooks-frames.ts
// captures Document, which it checks before asking the page world for the fonts and the worklets it
// recorded. There is no page world here, so it gets no answer and reports none.
// Import this module first and import single-file.ts dynamically, the way common.ts does.
//
// happy-dom rather than deno-dom, because core reads IDL properties and deno-dom implements almost
// none of them. Three of those gaps needed shims here, and the fourth was not noticed until it broke
// a suite: deno-dom does not reflect `.type`, so saveFilenameTemplateData() produced a
// `<script data-single-file-options>` carrying no type at all, which core's own
// `script[type="application/json"][data-single-file-options]` selector does not match. The harness
// was agreeing with itself and disagreeing with every browser. happy-dom reflects `type`, `media`,
// `rel` and `href`, resolves `href` against the base the way a browser does, keeps `xlink:href`, and
// implements both NS attribute methods, so no shim is needed for any of it.
import { Window as HappyWindow } from "npm:happy-dom@20.14.5";

export { createWindow };

type DOMWindow = Window & typeof globalThis;

// happy-dom's classes implement the DOM's types without declaring them, so a window is cast once
function asDOM(window: HappyWindow): DOMWindow {
	return window as unknown as DOMWindow;
}

/**
 * A window for a suite that drives the live-document half of a capture.
 * @param url the URL of its document, about:blank when omitted
 * @returns the window and its document as the core's functions take them; the window's element
 *   classes become the global ones, which getElementsInfo falls back to and reads unguarded, and its
 *   elements reflect referrerPolicy as a browser's do
 */
function createWindow(url?: string): { window: DOMWindow, document: Document } {
	const window = asDOM(new HappyWindow(url === undefined ? {} : { url }));
	Object.assign(globalThis, { HTMLElement: window.HTMLElement, SVGElement: window.SVGElement });
	reflectReferrerPolicy(window);
	return { window, document: window.document };
}

const window = asDOM(new HappyWindow());

Object.assign(globalThis, { DOMParser: window.DOMParser, Document: window.Document, Element: window.Element, window: globalThis });

// core/infobar.ts resets the host element by enumerating its computed style, so a capture that
// includes the infobar throws without this. The element it enumerates belongs to a document parsed
// by the DOMParser above, not to this window, and happy-dom answers for it all the same.
Object.assign(globalThis, { getComputedStyle: (element: Element) => window.getComputedStyle(element) });

// core reads the referrerPolicy IDL property, which a browser reflects "limited to only known values":
// matched case-insensitively, never trimmed, and "" for anything else. Measured in Chrome on
// "No-Referrer", " origin " and "bogus": "no-referrer", "", "". happy-dom returns the raw attribute
// for all three, so the reflection is redefined here the way the browser does it.
const REFERRER_POLICIES = ["no-referrer", "no-referrer-when-downgrade", "same-origin", "origin", "strict-origin", "origin-when-cross-origin", "strict-origin-when-cross-origin", "unsafe-url"];
function reflectReferrerPolicy(window: DOMWindow): void {
	[window.HTMLImageElement, window.HTMLLinkElement, window.HTMLScriptElement].forEach(elementClass => {
		Object.defineProperty(elementClass.prototype, "referrerPolicy", {
			configurable: true,
			get() {
				const value = (this.getAttribute("referrerpolicy") || "").toLowerCase();
				return REFERRER_POLICIES.includes(value) ? value : "";
			},
			set(value) {
				this.setAttribute("referrerpolicy", value);
			}
		});
	});
}

reflectReferrerPolicy(window);

// core reads the poster IDL property of a video to decide whether a poster has to be captured,
// and happy-dom 20 does not reflect it at all, so the attribute is reflected here. A browser
// would resolve it against the document base; the suites only test for its presence.
Object.defineProperty(window.HTMLVideoElement.prototype, "poster", {
	configurable: true,
	get(this: HTMLVideoElement): string {
		return this.getAttribute("poster") || "";
	},
	set(this: HTMLVideoElement, value: string) {
		this.setAttribute("poster", value);
	}
});

// happy-dom has a real MutationObserver, and that is the reason not to use it: the lazy loader
// observes the document while it loads deferred content, which has nothing to do here, and the stub
// keeps it from being called once per mutation for the length of a capture.
Object.assign(globalThis, {
	MutationObserver: class {
		observe(): void { }
		disconnect(): void { }
	}
});

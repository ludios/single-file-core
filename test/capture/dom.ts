// Model-output: Claude Opus 5.5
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
import { Window } from "npm:happy-dom@20.14.5";

const window = new Window();

globalThis.DOMParser = window.DOMParser as any;
globalThis.Document = window.Document as any;
globalThis.Element = window.Element as any;
globalThis.window = globalThis as any;

// core/infobar.ts resets the host element by enumerating its computed style, so a capture that
// includes the infobar throws without this. The element it enumerates belongs to a document parsed
// by the DOMParser above, not to this window, and happy-dom answers for it all the same.
globalThis.getComputedStyle = element => window.getComputedStyle(element as any) as any;

// happy-dom has a real MutationObserver, and that is the reason not to use it: the lazy loader
// observes the document while it loads deferred content, which has nothing to do here, and the stub
// keeps it from being called once per mutation for the length of a capture.
// core reads the referrerPolicy IDL property, which a browser reflects "limited to only known values":
// matched case-insensitively, never trimmed, and "" for anything else. Measured in Chrome on
// "No-Referrer", " origin " and "bogus": "no-referrer", "", "". happy-dom returns the raw attribute
// for all three, so the reflection is redefined here the way the browser does it.
const REFERRER_POLICIES = ["no-referrer", "no-referrer-when-downgrade", "same-origin", "origin", "strict-origin", "origin-when-cross-origin", "strict-origin-when-cross-origin", "unsafe-url"];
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

globalThis.MutationObserver = class {
	observe(): void { }
	disconnect(): void { }
} as any;

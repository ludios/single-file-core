// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
/*
 * Copyright 2010-2026 Gildas Lormeau
 * contact : gildas.lormeau <at> gmail.com
 *
 * This file is part of SingleFile.
 *
 *   The code in this file is free software: you can redistribute it and/or
 *   modify it under the terms of the GNU Affero General Public License
 *   (GNU AGPL) as published by the Free Software Foundation, either version 3
 *   of the License, or (at your option) any later version.
 *
 *   The code in this file is distributed in the hope that it will be useful,
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero
 *   General Public License for more details.
 *
 *   As additional permission under GNU AGPL version 3 section 7, you may
 *   distribute UNMODIFIED VERSIONS OF THIS file without the copy of the GNU
 *   AGPL normally required by section 4, provided you include this license
 *   notice and a URL through which recipients can access the Corresponding
 *   Source.
 */

import { stripTypes } from "../../strip-types.js";
import type { FontFaceData } from "../../core/types.ts";

// A face a page script creates with `new FontFace(family, source, descriptors)` is saved by
// insertFonts as an @font-face rule written from what the page-world hook reports. The hook used to
// report the family argument as the script passed it, and insertFonts writes it unquoted, so
// "Goudy Bookletter 1911", "Ahem!" or "a;b" became an invalid descriptor and the saved page lost the
// font, and a family passed with quotes changed meaning: Chrome and WebKit keep them as part of the
// name, Firefox reads them as CSS. It now reports the attributes of the FontFace object, which each
// engine serializes as valid CSS naming the family it actually uses. Measured on 2026-10-04 in
// Chromium 151, Firefox 153 and WebKit 26.5 with css-corpus/tmp-aster/fontface/hook-lane.mjs, which
// drives this hook in the three engines: 15 of 21 name and engine pairs lost the font before, none after.
//
// document.fonts.delete reported only `fontFace.family`, which never equalled the key of the face it
// added (raw family and constructor descriptors), so a deleted face was still saved. Both are now
// keyed by the attributes of the face, so the keys match. The stub FontFace below serializes the
// family the way Chromium does, with quotes.
//
// The faces used to be sent one event at a time to the extension's world, which recorded them in a
// map it kept listening for, and observed the document to listen again after document.open(). The
// page world now keeps them, and the extension's world asks for them when a capture needs them, so
// this suite drives both halves: the hook, and getFontsData() in content-hooks-frames.ts. A binary
// source used to be encoded in base64 as soon as the face was created; it is now copied then, and
// encoded only when it is asked for.

const HOOK_PATH = new URL("../../processors/hooks/content/content-hooks-frames-web.ts", import.meta.url);
const HOOKS_FRAMES_PATH = new URL("../../processors/hooks/content/content-hooks-frames.ts", import.meta.url);

const { btoa } = globalThis;

let failures = 0, base64Encodings = 0;

installStubs();
const NativeFontFace = globalThis.FontFace;
new Function(stripTypes(await Deno.readTextFile(HOOK_PATH)))();
const { getFontsData, getWorkletsData } = await import(HOOKS_FRAMES_PATH.href);

check("the hook replaces FontFace", globalThis.FontFace !== NativeFontFace);
check("the replaced FontFace still looks native",
	globalThis.FontFace.toString() === "function FontFace() { [native code] }" && globalThis.FontFace.name === "FontFace");
check("no face is reported before one is created", getFontsData().length === 0);

{
	const face = new globalThis.FontFace("Goudy Bookletter 1911", "url(font.woff2)");
	const detail = getFontData("\"Goudy Bookletter 1911\"");
	check("the constructor returns the native face", face instanceof NativeFontFace);
	check("a family that is invalid unquoted is reported as the engine serializes it", Boolean(detail));
	check("the source is reported as given", detail && detail.src === "url(font.woff2)");
	check("descriptors left at their defaults are not reported", detail && sameKeys(detail, ["font-family", "src"]));
}

{
	new globalThis.FontFace("'Quoted Font'", "url(font.woff2)", { weight: "700", unicodeRange: "U+41" });
	const detail = getFontData("\"'Quoted Font'\"");
	check("quotes passed in the family are reported the way the engine reads them", Boolean(detail));
	check("descriptors are reported from the face", detail && detail["font-weight"] === "700" && detail["unicode-range"] === "U+41");
}

// size-adjust was missing from the descriptors the hook reports, so a scripted face lost it and its
// text was drawn at another size. Measured on 2026-10-04 in Chromium 151, Firefox 153 and WebKit 26.5
// with css-corpus/tmp-aster/fontface/size-adjust-probe.mjs.
{
	new globalThis.FontFace("Adjusted", "url(font.woff2)", { sizeAdjust: "90%" } as FontFaceDescriptors);
	const detail = getFontData("\"Adjusted\"");
	check("size-adjust is reported", detail && detail["size-adjust"] === "90%");
}

{
	const count = getFontsData().length;
	new globalThis.FontFace("Broken", "url(font.woff2)", { weight: "invalid" });
	const fontsData = getFontsData();
	check("a face the engine rejected reports no family, so insertFonts skips it",
		fontsData.length === count + 1 && !("font-family" in fontsData[fontsData.length - 1]));
}

{
	const face = new globalThis.FontFace("Deleted Font", "url(font.woff2)", { style: "italic" });
	check("a face is reported once created", Boolean(getFontData("\"Deleted Font\"")));
	globalThis.document.fonts.delete(face);
	check("deleting a face removes the face its creation added", !getFontData("\"Deleted Font\""));
}

{
	const bytes = new Uint8Array([0x77, 0x4f, 0x46, 0x32]);
	new globalThis.FontFace("Binary", bytes.buffer);
	bytes[0] = 0;
	check("a binary source is not encoded when the face is created", base64Encodings === 0);
	const detail = getFontData("\"Binary\"");
	check("a binary source is reported as a data URI of the bytes it had when the face was created",
		detail && detail.src === "url(data:application/octet-stream;base64," + btoa("wOF2") + ")");
	const encodings = base64Encodings;
	getFontsData();
	check("a binary source is encoded once however many captures ask for it", base64Encodings === encodings);
}

// a typed array was passed through as is, and insertFonts wrote it as a list of numbers
{
	const bytes = new Uint8Array([0, 0x77, 0x4f, 0x46, 0x46, 0]);
	new globalThis.FontFace("View", bytes.subarray(1, 5));
	const detail = getFontData("\"View\"");
	check("a typed array source is reported as a data URI of the bytes it views",
		detail && detail.src === "url(data:application/octet-stream;base64," + btoa("wOFF") + ")");
}

// The page world answered with JSON at first, built with the page's own prototypes. Prototype.js
// defines Array.prototype.toJSON, which made the answer a string that failed every save of the page,
// and replaces Array.from with $A, which returns nothing for the values of a Map. It now answers with
// objects, which the browser copies to the extension's world. In this harness both worlds share one
// realm, so the $A below is the one the extension's world sees too: it copies an array, as $A does.
{
	const { from } = Array;
	const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, "toJSON");
	Array.from = iterable => {
		const length = (iterable && iterable.length) || 0, results = new Array(length);
		for (let index = 0; index < length; index++) {
			results[index] = iterable[index];
		}
		return results;
	};
	// the page's toJSON garbles an array of objects, which is what the hook's answer has to survive
	// eslint-disable-next-line typescript/no-base-to-string
	Object.assign(Array.prototype, { toJSON(this: unknown[]) { return "[" + this.join(",") + "]"; } });
	const fontsData = getFontsData();
	Array.from = from;
	if (descriptor) {
		Object.defineProperty(Array.prototype, "toJSON", descriptor);
	} else {
		Reflect.deleteProperty(Array.prototype, "toJSON");
	}
	check("the faces are reported when the page replaces Array.from and defines Array.prototype.toJSON",
		Array.isArray(fontsData) && fontsData.some(fontData => fontData["font-family"] === "\"Goudy Bookletter 1911\""));
}

// a frame read by its parent is asked for its own faces, not for those of the parent
check("a document without the page-world hook reports no face", getFontsData(new globalThis.Document()).length === 0);

// the face is recorded while the page waits for the constructor, which used to report it later
{
	const buffer = new ArrayBuffer(4);
	buffer.transfer();
	let error;
	try {
		new globalThis.FontFace("Detached", buffer);
	} catch (thrownError) {
		error = thrownError;
	}
	check("a source the hook cannot copy does not make the constructor throw", !error);
}

{
	globalThis.document.fonts.clear();
	check("clearing the fonts removes every face", getFontsData().length === 0);
}

{
	check("no worklet is reported before one is added", getWorkletsData().length === 0);
	void (globalThis.CSS as unknown as { paintWorklet: Worklet }).paintWorklet.addModule("worklet.js", { credentials: "include" });
	const worklets = getWorkletsData();
	check("a worklet is reported with its resolved URL and its options",
		worklets.length === 1 && worklets[0].moduleURL === "https://example.com/dir/worklet.js" && worklets[0].options.credentials === "include");
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
Deno.exit(failures ? 1 : 0);

function getFontData(family: string): FontFaceData {
	return getFontsData().find(fontData => fontData["font-family"] === family);
}

function sameKeys(object: object, keys: string[]): boolean {
	return Object.keys(object).sort().join() === keys.slice().sort().join();
}

function check(label: string, condition: unknown): void {
	if (!condition) {
		failures++;
	}
	console.log((condition ? "PASS" : "FAIL") + " " + label);
}

// the stub models only what the hook touches while it installs itself and while it reports a face,
// and a document that calls its listeners, so that a request is answered synchronously the way a
// browser answers it; it is deliberately not a DOM
function installStubs(): void {
	class StubFontFace {
		declare family: string;
		declare style: string;
		declare weight: string;
		declare stretch: string;
		declare unicodeRange: string;
		declare featureSettings: string;
		declare variationSettings: string;
		declare display: string;
		declare ascentOverride: string;
		declare descentOverride: string;
		declare lineGapOverride: string;
		declare sizeAdjust: string;
		constructor(family: string, source: unknown, descriptors: FontFaceDescriptors & { sizeAdjust?: string } = {}) {
			const parsed = Object.values(descriptors).every(value => value !== "invalid");
			this.family = parsed ? "\"" + family.replace(/\\/g, "\\\\").replace(/"/g, "\\\"") + "\"" : "";
			this.style = parsed ? descriptors.style || "normal" : "";
			this.weight = parsed ? descriptors.weight || "normal" : "";
			this.stretch = parsed ? "normal" : "";
			this.unicodeRange = parsed ? descriptors.unicodeRange || "U+0-10FFFF" : "";
			this.featureSettings = parsed ? "normal" : "";
			this.variationSettings = parsed ? "normal" : "";
			this.display = parsed ? "auto" : "";
			this.ascentOverride = parsed ? "normal" : "";
			this.descentOverride = parsed ? "normal" : "";
			this.lineGapOverride = parsed ? "normal" : "";
			this.sizeAdjust = parsed ? descriptors.sizeAdjust || "100%" : "";
		}
	}
	class StubDocument {
		declare listeners: Map<string, Set<(event: Event) => void>>;
		declare baseURI: string;
		declare documentElement: object;
		declare fonts: object;
		constructor() {
			this.listeners = new Map();
			this.baseURI = "https://example.com/dir/page.html";
			this.documentElement = {};
			this.fonts = { add() { }, delete() { return true; }, clear() { }, forEach() { } };
		}
		addEventListener(type: string, listener: (event: Event) => void): void {
			if (!this.listeners.has(type)) {
				this.listeners.set(type, new Set());
			}
			this.listeners.get(type).add(listener);
		}
		removeEventListener(type: string, listener: (event: Event) => void): void {
			if (this.listeners.has(type)) {
				this.listeners.get(type).delete(listener);
			}
		}
		dispatchEvent(event: Event): boolean {
			[...(this.listeners.get(event.type) || [])].forEach(listener => listener(event));
			return true;
		}
		querySelectorAll(): Element[] {
			return [];
		}
	}
	function StubElement(): void { }
	StubElement.prototype.attachShadow = function () { return {}; };
	class StubEvent { declare type: string; constructor(type: string) { this.type = type; } }
	const nativeBtoa = globalThis.btoa;
	Object.assign(globalThis, {
		FontFace: StubFontFace,
		Element: StubElement,
		CSSStyleSheet: class CSSStyleSheet { },
		CSS: { paintWorklet: { addModule(): Promise<void> { return Promise.resolve(); } } },
		CustomEvent: class CustomEvent {
			declare type: string;
			declare detail: unknown;
			constructor(type: string, init: CustomEventInit = {}) {
				this.type = type;
				this.detail = init.detail;
			}
		},
		Event: StubEvent,
		UIEvent: StubEvent,
		screen: { width: 0, height: 0 },
		fetch: () => Promise.reject(new Error("the hook test makes no request")),
		btoa(data: string): string {
			base64Encodings++;
			return nativeBtoa(data);
		},
		window: globalThis,
		Document: StubDocument,
		document: new StubDocument()
	});
}

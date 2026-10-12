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

// The page-world hook answers the extension through listeners on the document, and opening a
// document removes every listener of the document and of the window: document.open() always does it,
// and write() or writeln() do it when the document is not being parsed. A self-extracting page
// displays itself that way. The hook used to observe the children of the document for as long as the
// page lived, to add its listeners back when they changed, so every page had an observer before
// anything was saved. It now announces these calls on the document they open, before the listeners
// are removed, and the listeners of every world add themselves back once the call has returned. The
// stub document below models the rules this turns on: reopening it removes its listeners, and
// write() reopens it unless it is being parsed.

const FETCH_SUPPORTED_REQUEST_EVENT = "single-file-request-fetch-supported";
const FETCH_SUPPORTED_RESPONSE_EVENT = "single-file-response-fetch-supported";
const DOCUMENT_OPEN_EVENT = "single-file-document-open";
const HOOK_PATH = new URL("../../processors/hooks/content/content-hooks-frames-web.ts", import.meta.url);

let failures = 0, mutationObservers = 0, addedListeners = 0;

const StubDocument = installStubs();
const document = new StubDocument();
Object.assign(globalThis, { document });
const { open, write, writeln } = StubDocument.prototype;
new Function(stripTypes(await Deno.readTextFile(HOOK_PATH)))();

check("the hook creates no MutationObserver", mutationObservers === 0);
check("the hook answers a request once loaded", isAnswered());
["open", "write", "writeln"].forEach((methodName, index) => {
	const method = StubDocument.prototype[methodName];
	check(`the hook replaces ${methodName}()`, method !== [open, write, writeln][index]);
	check(`the replaced ${methodName}() still looks native`,
		method.toString() === `function ${methodName}() { [native code] }` && method.name === methodName && method.length === 0);
});

{
	let listenedWhenAnnounced;
	document.addEventListener(DOCUMENT_OPEN_EVENT, () => listenedWhenAnnounced = document.listeners.has(FETCH_SUPPORTED_REQUEST_EVENT));
	const result = document.open();
	check("open() returns what the native method returns", result === document);
	check("open() is announced while the listeners are still there", listenedWhenAnnounced === true);
	check("the listeners are removed by open() itself", !isAnswered());
	await nextMicrotask();
	check("the hook answers a request again once open() has returned", isAnswered());
	document.close();
}

{
	document.open();
	document.open();
	await nextMicrotask();
	check("the hook answers a request after open() is called on a document already opened", isAnswered());
	document.close();
}

{
	document.open();
	await nextMicrotask();
	const announcements = countAnnouncements(document);
	const listeners = addedListeners;
	document.currentScript = {};
	document.write("<p>");
	document.writeln("<p>");
	document.currentScript = null;
	await nextMicrotask();
	check("write() and writeln() from a script the document is parsing are not announced", announcements() === 0);
	check("and add no listener", addedListeners === listeners);
	document.close();
}

{
	document.write("<p>");
	await nextMicrotask();
	check("the hook answers a request after write() reopens a parsed document", isAnswered());
	document.close();
	document.writeln("<p>");
	await nextMicrotask();
	check("the hook answers a request after writeln() reopens a parsed document", isAnswered());
}

// a timer or an event handler can write while the document is loading, with no script being parsed
{
	document.readyState = "loading";
	document.write("<p>");
	await nextMicrotask();
	check("the hook answers a request after write() reopens a loading document from outside a script", isAnswered());
	document.close();
}

// a parent page can call these methods on the document of a frame, through its own prototype
{
	const otherDocument = new StubDocument();
	const announcements = countAnnouncements(otherDocument);
	const listeners = addedListeners;
	otherDocument.open();
	await nextMicrotask();
	check("reopening another document is announced on that document", announcements() === 1);
	check("and adds nothing to this one", addedListeners === listeners);
	otherDocument.close();
}

{
	document.failToListen = true;
	let error;
	try {
		document.open();
	} catch (thrownError) {
		error = thrownError;
	}
	document.failToListen = false;
	check("adding the listeners back cannot make the page's call throw", !error);
	await nextMicrotask();
	document.close();
}

{
	const xmlDocument = new StubDocument();
	xmlDocument.xml = true;
	let error;
	try {
		xmlDocument.open();
	} catch (thrownError) {
		error = thrownError;
	}
	check("an error thrown by the native method is thrown to the caller", error && error.name === "InvalidStateError");
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
Deno.exit(failures ? 1 : 0);

function isAnswered(): boolean {
	let answered = false;
	const onResponse = () => answered = true;
	document.addEventListener(FETCH_SUPPORTED_RESPONSE_EVENT, onResponse);
	document.dispatchEvent(new globalThis.CustomEvent(FETCH_SUPPORTED_REQUEST_EVENT));
	document.removeEventListener(FETCH_SUPPORTED_RESPONSE_EVENT, onResponse);
	return answered;
}

function countAnnouncements(doc: InstanceType<typeof StubDocument>): () => number {
	let count = 0;
	doc.addEventListener(DOCUMENT_OPEN_EVENT, () => count++);
	return () => count;
}

function nextMicrotask(): Promise<void> {
	return new Promise<void>(resolve => setTimeout(resolve, 0));
}

function check(label: string, condition: unknown): void {
	if (!condition) {
		failures++;
	}
	console.log((condition ? "PASS" : "FAIL") + " " + label);
}

// the stub models only what the hook touches while it installs itself, and a document whose open(),
// write() and writeln() follow the rules above; it is deliberately not a DOM
function installStubs() {
	abstract class StubDocumentBase {
		declare xml: boolean;
		declare currentScript: object | null;
		declare readyState: string;
		abstract reopen(): void;
		open(): this {
			if (this.xml) {
				const error = new Error("open() is not supported on XML documents");
				error.name = "InvalidStateError";
				throw error;
			}
			this.reopen();
			return this;
		}
		write(..._text: string[]): void {
			if (!this.currentScript) {
				this.reopen();
			}
		}
		writeln(..._text: string[]): void {
			this.write();
		}
		close(): void {
			this.readyState = "complete";
		}
	}
	class StubDocument extends StubDocumentBase {
		declare listeners: Map<string, Set<(event: Event) => void>>;
		declare documentElement: object;
		declare fonts: object;
		declare failToListen: boolean;
		constructor() {
			super();
			this.listeners = new Map();
			this.readyState = "complete";
			this.currentScript = null;
			this.documentElement = {};
			this.fonts = { add() { }, delete() { return true; }, clear() { }, forEach() { } };
		}
		reopen(): void {
			this.listeners.clear();
			this.readyState = "loading";
		}
		addEventListener(type: string, listener: (event: Event) => void): void {
			if (this.failToListen) {
				throw new Error("the page broke addEventListener");
			}
			if (Object.is(this, globalThis.document)) {
				addedListeners++;
			}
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
			Array.from(this.listeners.get(event.type) || []).forEach(listener => listener(event));
			return true;
		}
		querySelectorAll(): Element[] {
			return [];
		}
	}
	function StubElement(): void { }
	StubElement.prototype.attachShadow = function () { return {}; };
	class StubEvent { declare type: string; constructor(type: string) { this.type = type; } }
	Object.assign(globalThis, {
		Element: StubElement,
		CSSStyleSheet: class CSSStyleSheet { },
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
		MutationObserver: class MutationObserver {
			constructor() { mutationObservers++; }
			observe(): void { }
		},
		fetch: () => Promise.reject(new Error("the hook test makes no request"))
	});
	return StubDocument;
}

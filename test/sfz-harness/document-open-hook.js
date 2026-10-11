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

// The page-world hook answers the extension through listeners on the document, and opening a
// document removes every listener of the document and of the window: document.open() always does it,
// and write() or writeln() do it when they are called after the parsing of the document has ended. A
// self-extracting page displays itself that way. The hook used to observe the children of the
// document for as long as the page lived, to add its listeners back when they changed, so every page
// had an observer before anything was saved. It now adds them back after the calls that reopen the
// document. The stub document below models the one rule this turns on: reopening it removes its
// listeners and replaces its root element.

const FETCH_SUPPORTED_REQUEST_EVENT = "single-file-request-fetch-supported";
const FETCH_SUPPORTED_RESPONSE_EVENT = "single-file-response-fetch-supported";
const HOOK_PATH = new URL("../../processors/hooks/content/content-hooks-frames-web.js", import.meta.url);

let failures = 0, mutationObservers = 0, addedListeners = 0;

const StubDocument = installStubs();
const { open, write, writeln } = StubDocument.prototype;
new Function(await Deno.readTextFile(HOOK_PATH))();
const document = globalThis.document;

check("the hook creates no MutationObserver", mutationObservers === 0);
check("the hook answers a request once loaded", isAnswered());
["open", "write", "writeln"].forEach((methodName, index) => {
	const method = StubDocument.prototype[methodName];
	check(`the hook replaces ${methodName}()`, method !== [open, write, writeln][index]);
	check(`the replaced ${methodName}() still looks native`,
		method.toString() === `function ${methodName}() { [native code] }` && method.name === methodName && method.length === 0);
});

{
	const result = document.open();
	check("open() returns what the native method returns", result === document);
	check("the hook still answers a request after open()", isAnswered());
	document.write("<p>");
	document.close();
}

{
	document.open();
	document.open();
	check("the hook still answers a request after open() is called on a document already opened", isAnswered());
	document.close();
}

// the first write() after open() creates the root element, which the hook cannot tell from a write()
// that reopened the document, so it adds its listeners again, which adds nothing to the document
{
	document.open();
	document.write("<p>");
	const listeners = addedListeners;
	document.write("<p>");
	document.writeln("<p>");
	check("write() and writeln() add nothing while the document is parsed", addedListeners === listeners);
	document.close();
}

{
	document.write("<p>");
	check("the hook still answers a request after write() reopens a parsed document", isAnswered());
	document.close();
	document.writeln("<p>");
	check("the hook still answers a request after writeln() reopens a parsed document", isAnswered());
	document.close();
}

{
	const otherDocument = new StubDocument();
	const listeners = addedListeners;
	otherDocument.open();
	otherDocument.write("<p>");
	otherDocument.close();
	check("reopening another document adds nothing to this one", addedListeners === listeners && !otherDocument.listeners.size);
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

function isAnswered() {
	let answered = false;
	const onResponse = () => answered = true;
	document.addEventListener(FETCH_SUPPORTED_RESPONSE_EVENT, onResponse);
	document.dispatchEvent(new globalThis.CustomEvent(FETCH_SUPPORTED_REQUEST_EVENT));
	document.removeEventListener(FETCH_SUPPORTED_RESPONSE_EVENT, onResponse);
	return answered;
}

function check(label, condition) {
	if (!condition) {
		failures++;
	}
	console.log((condition ? "PASS" : "FAIL") + " " + label);
}

// the stub models only what the hook touches while it installs itself, and a document whose open(),
// write() and writeln() follow the rules above: reopening it leaves it without a root element until
// something is written; it is deliberately not a DOM
function installStubs() {
	class StubDocumentBase {
		open() {
			if (this.xml) {
				const error = new Error("open() is not supported on XML documents");
				error.name = "InvalidStateError";
				throw error;
			}
			this.reopen();
			return this;
		}
		write() {
			if (!this.parsing) {
				this.reopen();
			}
			if (!this.documentElement) {
				this.documentElement = {};
			}
		}
		writeln() {
			this.write();
		}
		close() {
			this.parsing = false;
		}
	}
	class StubDocument extends StubDocumentBase {
		constructor() {
			super();
			this.listeners = new Map();
			this.documentElement = {};
			this.parsing = false;
			this.fonts = { add() { }, delete() { return true; }, clear() { }, forEach() { } };
		}
		reopen() {
			this.listeners.clear();
			this.documentElement = null;
			this.parsing = true;
		}
		addEventListener(type, listener) {
			if (this == globalThis.document) {
				addedListeners++;
			}
			if (!this.listeners.has(type)) {
				this.listeners.set(type, new Set());
			}
			this.listeners.get(type).add(listener);
		}
		removeEventListener(type, listener) {
			if (this.listeners.has(type)) {
				this.listeners.get(type).delete(listener);
			}
		}
		dispatchEvent(event) {
			Array.from(this.listeners.get(event.type) || []).forEach(listener => listener(event));
			return true;
		}
		querySelectorAll() {
			return [];
		}
	}
	function StubElement() { }
	StubElement.prototype.attachShadow = function () { return {}; };
	globalThis.Element = StubElement;
	globalThis.CSSStyleSheet = class CSSStyleSheet { };
	globalThis.CustomEvent = class CustomEvent {
		constructor(type, init = {}) {
			this.type = type;
			this.detail = init.detail;
		}
	};
	globalThis.Event = class Event { constructor(type) { this.type = type; } };
	globalThis.UIEvent = globalThis.Event;
	globalThis.screen = { width: 0, height: 0 };
	globalThis.MutationObserver = class MutationObserver {
		constructor() { mutationObservers++; }
		observe() { }
	};
	globalThis.fetch = () => Promise.reject(new Error("the hook test makes no request"));
	globalThis.document = new StubDocument();
	return StubDocument;
}

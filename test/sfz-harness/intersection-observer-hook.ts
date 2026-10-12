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

// When deferred content is loaded, the page-world hook calls every IntersectionObserver of the page
// with the targets it observes, as if they were all visible, so that images loaded on intersection
// are loaded. It used to record them by giving each observer its own observe() and unobserve()
// methods, and held the observers and their targets in maps for as long as the page lived:
// disconnect() was not recorded, so an observer a page disconnected, and the detached elements it
// observed, were never released. An observer was also forgotten when its last target was
// unobserved, which is what a lazy loader does once the images it watches are loaded, so the images
// it observed afterwards were never loaded. A class extending IntersectionObserver lost its own
// methods, because the hook built a native instance whatever the class.
//
// The methods are now replaced once on the prototype, and the observers and their targets are held
// through weak references, so that what the page drops is released: in Chrome and Firefox, an
// element still in the document stays reachable through one, and a detached element does not. The
// observers are recorded only in the top window, the one where they are called. The stub
// IntersectionObserver below never calls back by itself: the only calls this suite sees are the ones
// the hook makes.

const LOAD_DEFERRED_CONTENT_START_EVENT = "single-file-load-deferred-content-start";
const LOAD_DEFERRED_CONTENT_END_EVENT = "single-file-load-deferred-content-end";
const HOOK_PATH = new URL("../../processors/hooks/content/content-hooks-frames-web.ts", import.meta.url);

let failures = 0;

const NativeIntersectionObserver = installStubs();
const nativeMethods = ["observe", "unobserve", "disconnect"].map(methodName => NativeIntersectionObserver.prototype[methodName]);
new Function(stripTypes(await Deno.readTextFile(HOOK_PATH)))();
const IntersectionObserver = globalThis.IntersectionObserver;

check("the hook replaces IntersectionObserver", !Object.is(IntersectionObserver, NativeIntersectionObserver));
check("the replaced IntersectionObserver still looks native",
	IntersectionObserver.toString() === "function IntersectionObserver() { [native code] }" &&
	IntersectionObserver.name === "IntersectionObserver" && IntersectionObserver.length === 1);
["observe", "unobserve", "disconnect"].forEach((methodName, index) => {
	const method = NativeIntersectionObserver.prototype[methodName];
	check(`the hook replaces ${methodName}() on the prototype`, method !== nativeMethods[index]);
	check(`the replaced ${methodName}() still looks native`,
		method.toString() === `function ${methodName}() { [native code] }` && method.name === methodName &&
		method.length === nativeMethods[index].length);
});

{
	const calls = [];
	const observer = new IntersectionObserver(function (entries, observerArgument) {
		calls.push({ targets: entries.map(entry => entry.target), self: this, observerArgument, entries });
	});
	check("an observer is an instance of the native class", observer instanceof NativeIntersectionObserver && observer instanceof IntersectionObserver);
	check("an observer has no method of its own", !Object.getOwnPropertyNames(observer).some(name => ["observe", "unobserve", "disconnect"].includes(name)));
	const first = new StubElement(), second = new StubElement(), hidden = new StubElement(0);
	observer.observe(first);
	observer.observe(second);
	observer.observe(first);
	observer.observe(hidden);
	check("the native observe() is still called", observedTargets(observer).size === 3);
	loadDeferredContent();
	check("the observer is called once with each target it observes", calls.length === 1 && sameTargets(calls[0].targets, [first, second]));
	check("the observer is called as the page would be called", calls[0].self === observer && calls[0].observerArgument === observer);
	check("the targets are reported as intersecting", calls[0].entries.every(entry => entry.isIntersecting && entry.intersectionRatio === 1));

	calls.length = 0;
	observer.unobserve(second);
	loadDeferredContent();
	check("an unobserved target is not reported", calls.length === 1 && sameTargets(calls[0].targets, [first]));

	calls.length = 0;
	observer.unobserve(first);
	observer.unobserve(hidden);
	loadDeferredContent();
	check("an observer with no target is not called", calls.length === 0);

	const later = new StubElement();
	observer.observe(later);
	loadDeferredContent();
	check("an observer is still called for the targets it observes after it unobserved its last one",
		calls.length === 1 && sameTargets(calls[0].targets, [later]));

	calls.length = 0;
	observer.disconnect();
	loadDeferredContent();
	check("a disconnected observer is not called", calls.length === 0);
	check("the native disconnect() is still called", observedTargets(observer).size === 0);
}

{
	let called = false;
	const observer = new IntersectionObserver(() => called = true);
	observer.observe(new StubElement());
	observer.disconnect();
	loadDeferredContent();
	check("an observer disconnected while it observes targets is not called", !called);
}

{
	class LazyObserver extends IntersectionObserver {
		isLazy() {
			return true;
		}
	}
	const targets = [];
	const observer = new LazyObserver(entries => entries.forEach(entry => targets.push(entry.target)));
	const target = new StubElement();
	observer.observe(target);
	check("a class extending IntersectionObserver keeps its own methods", observer instanceof LazyObserver && observer.isLazy && observer.isLazy());
	loadDeferredContent();
	check("an instance of a class extending IntersectionObserver is called", sameTargets(targets, [target]));
	observer.disconnect();
}

{
	const targets = [];
	const observer = new IntersectionObserver(entries => entries.forEach(entry => targets.push(entry.target)));
	const target = new StubElement();
	observer.observe(target);
	observer.unobserve(target);
	observer.observe(target);
	loadDeferredContent();
	check("a target observed again after it was unobserved is reported", sameTargets(targets, [target]));
	targets.length = 0;
	observer.disconnect();
	observer.observe(target);
	loadDeferredContent();
	check("a target observed again after a disconnection is reported", sameTargets(targets, [target]));
	observer.disconnect();
}

{
	let error;
	try {
		IntersectionObserver.prototype.observe.call({}, new StubElement());
	} catch (thrownError) {
		error = thrownError;
	}
	check("an error thrown by the native method is thrown to the caller", error instanceof TypeError);
}

// the observers are only called in the top window, so a frame does not record them
{
	const top = globalThis.top;
	Object.assign(globalThis, { top: {} });
	Object.assign(globalThis, { IntersectionObserver: NativeIntersectionObserver });
	new Function(stripTypes(await Deno.readTextFile(HOOK_PATH)))();
	check("the hook leaves IntersectionObserver alone in a frame", Object.is(globalThis.IntersectionObserver, NativeIntersectionObserver));
	globalThis.top = top;
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
Deno.exit(failures ? 1 : 0);

function loadDeferredContent(): void {
	globalThis.document.dispatchEvent(new globalThis.CustomEvent(LOAD_DEFERRED_CONTENT_START_EVENT, { detail: "{}" }));
	globalThis.document.dispatchEvent(new globalThis.CustomEvent(LOAD_DEFERRED_CONTENT_END_EVENT));
}

function sameTargets(targets: unknown[], expectedTargets: unknown[]): boolean {
	return targets.length === expectedTargets.length && targets.every((target, index) => target === expectedTargets[index]);
}

// the targets the stub holds for an observer, through the native methods the hook's replacements
// still call
function observedTargets(observer: IntersectionObserver): Set<Element> {
	return (observer as unknown as InstanceType<typeof NativeIntersectionObserver>).observed;
}

function check(label: string, condition: unknown): void {
	if (!condition) {
		failures++;
	}
	console.log((condition ? "PASS" : "FAIL") + " " + label);
}

// the stub models only what the hook touches while it installs itself and while it loads deferred
// content in a top window whose content fits in the viewport; it is deliberately not a DOM
function StubElement(size = 10): void {
	this.size = size;
}

function installStubs() {
	class StubIntersectionObserver {
		declare observed: Set<Element>;
		constructor(callback: IntersectionObserverCallback) {
			if (typeof callback != "function") {
				throw new TypeError("The callback provided as parameter 1 is not a function.");
			}
			this.observed = new Set();
		}
		observe(target: Element): void {
			if (!(this instanceof StubIntersectionObserver)) {
				throw new TypeError("Illegal invocation");
			}
			this.observed.add(target);
		}
		unobserve(target: Element): void {
			this.observed.delete(target);
		}
		disconnect(): void {
			this.observed.clear();
		}
	}
	class StubDocument {
		declare listeners: Map<string, Set<(event: Event) => void>>;
		declare documentElement: object;
		declare scrollingElement: object;
		declare fonts: object;
		constructor() {
			this.listeners = new Map();
			this.documentElement = {};
			this.scrollingElement = Object.create({
				clientHeight: 100, clientWidth: 100, scrollHeight: 100, scrollWidth: 100,
				getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 100 }; }
			});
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
			Array.from(this.listeners.get(event.type) || []).forEach(listener => listener(event));
			return true;
		}
		querySelectorAll(): Element[] {
			return [];
		}
	}
	StubElement.prototype.attachShadow = function () { return {}; };
	StubElement.prototype.getBoundingClientRect = function () {
		return { top: 0, left: 0, width: this.size, height: this.size };
	};
	class StubEvent { declare type: string; constructor(type: string) { this.type = type; } }
	Object.assign(globalThis, {
		Element: StubElement,
		Image: class Image { },
		IntersectionObserver: StubIntersectionObserver,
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
		fetch: () => Promise.reject(new Error("the hook test makes no request")),
		window: globalThis,
		top: globalThis,
		document: new StubDocument()
	});
	return StubIntersectionObserver;
}

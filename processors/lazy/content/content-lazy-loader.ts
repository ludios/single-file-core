/*
 * Copyright 2010-2022 Gildas Lormeau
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

import * as hooksFrames from "./../../hooks/content/content-hooks-frames.ts";
import {
	LAZY_SRC_ATTRIBUTE_NAME,
	SINGLE_FILE_UI_ELEMENT_CLASS
} from "./../../../core/helper.ts";
import type { CaptureOptions } from "./../../../core/types.ts";
const helper = {
	LAZY_SRC_ATTRIBUTE_NAME,
	SINGLE_FILE_UI_ELEMENT_CLASS
};

const MAX_IDLE_TIMEOUT_CALLS = 10;
// the wait ends this many idle times after it started, even on a page that keeps changing an image
const MAX_WAIT_IDLE_TIMES = 40;
const ATTRIBUTES_MUTATION_TYPE = "attributes";
const CHILD_LIST_MUTATION_TYPE = "childList";
const STYLESHEET_TAG_NAMES = ["STYLE", "LINK"];
const SCROLLABLE_OVERFLOW_VALUES = ["auto", "scroll", "overlay"];
const SCROLLABLE_ELEMENT_MIN_SIZE_RATIO = 1 / 3;

const browser = globalThis.browser;
const document = globalThis.document;
const MutationObserver = globalThis.MutationObserver;
// the timers the background keeps for this frame, and the ones kept here when it cannot be reached
const timeouts = new Map();
const regularTimeouts = new Map();

let idleTimeoutCalls, waitDeadline;

if (browser && browser.runtime && browser.runtime.onMessage && browser.runtime.onMessage.addListener) {
	browser.runtime.onMessage.addListener(message => {
		if (message.method == "singlefile.lazyTimeout.onTimeout") {
			const timeoutData = timeouts.get(message.type);
			if (timeoutData) {
				timeouts.delete(message.type);
				try {
					timeoutData.callback();
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					clearRegularTimeout(message.type);
				}
			}
		}
	});
}

export {
	process,
	resetZoomLevel
};

async function process(options: CaptureOptions): Promise<void> {
	if (document.documentElement) {
		timeouts.clear();
		const bodyHeight = document.body ? Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) : document.documentElement.scrollHeight;
		const bodyWidth = document.body ? Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) : document.documentElement.scrollWidth;
		if (bodyHeight > globalThis.innerHeight || bodyWidth > globalThis.innerWidth) {
			const maxScrollY = Math.max(bodyHeight - (globalThis.innerHeight * 1.5), 0);
			const maxScrollX = Math.max(bodyWidth - (globalThis.innerWidth * 1.5), 0);
			if (globalThis.scrollY < maxScrollY || globalThis.scrollX < maxScrollX) {
				return triggerLazyLoading(options);
			}
		} else if (findScrollableElement()) {
			return triggerLazyLoading(options);
		}
	}
}

function findScrollableElement(): Element {
	const minHeight = globalThis.innerHeight * SCROLLABLE_ELEMENT_MIN_SIZE_RATIO;
	const minWidth = globalThis.innerWidth * SCROLLABLE_ELEMENT_MIN_SIZE_RATIO;
	let elements: Element[] = [document.documentElement];
	while (elements.length) {
		const descendants: Element[] = [];
		for (const element of elements) {
			for (const child of element.children) {
				if (child.clientHeight >= minHeight && child.clientWidth >= minWidth) {
					if (isScrollable(child)) {
						return child;
					}
					descendants.push(child);
				}
			}
		}
		elements = descendants;
	}
}

function isScrollable(element: Element): boolean {
	const style = globalThis.getComputedStyle(element);
	return (SCROLLABLE_OVERFLOW_VALUES.includes(style.overflowY) && element.scrollHeight > element.clientHeight) ||
		(SCROLLABLE_OVERFLOW_VALUES.includes(style.overflowX) && element.scrollWidth > element.clientWidth);
}

function resetZoomLevel(options: CaptureOptions): void {
	hooksFrames.loadDeferredContentResetZoomLevel(options);
}

function triggerLazyLoading(options: CaptureOptions): Promise<void> {
	idleTimeoutCalls = 0;
	waitDeadline = Date.now() + options.loadDeferredContentMaxIdleTime * MAX_WAIT_IDLE_TIMES;
	return new Promise(async resolve => { // eslint-disable-line  no-async-promise-executor
		let loadingImages;
		const pendingImages = new Set();
		const observer = new MutationObserver(async mutations => {
			const attributeMutations = mutations.filter(mutation => mutation.type == ATTRIBUTES_MUTATION_TYPE);
			const insertedStylesheets = mutations.filter(mutation => mutation.type == CHILD_LIST_MUTATION_TYPE &&
				Array.from(mutation.addedNodes).some((node: Element) => node.tagName && STYLESHEET_TAG_NAMES.includes(node.tagName.toUpperCase()) &&
					(!node.classList || !node.classList.contains(helper.SINGLE_FILE_UI_ELEMENT_CLASS))));
			const updated = attributeMutations.filter((mutation: MutationRecord & { target: Element & { src?: string } }) => {
				if (mutation.attributeName == "src") {
					mutation.target.setAttribute(helper.LAZY_SRC_ATTRIBUTE_NAME, mutation.target.src);
					mutation.target.addEventListener("load", onResourceLoad);
				}
				if (mutation.attributeName == "src" || mutation.attributeName == "srcset" ||
					(mutation.target.tagName && mutation.target.tagName.toUpperCase() == "SOURCE")) {
					return !mutation.target.classList || !mutation.target.classList.contains(helper.SINGLE_FILE_UI_ELEMENT_CLASS);
				}
			});
			if (updated.length || insertedStylesheets.length) {
				loadingImages = true;
				await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
				if (!pendingImages.size) {
					await deferLazyLoadEnd(observer, options, cleanupAndResolve);
				}
			}
		});
		await setIdleTimeout(options.loadDeferredContentMaxIdleTime * 2);
		await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
		observer.observe(document, { subtree: true, childList: true, attributes: true });
		document.addEventListener(hooksFrames.LOAD_IMAGE_EVENT, onImageLoadEvent);
		document.addEventListener(hooksFrames.IMAGE_LOADED_EVENT, onImageLoadedEvent);
		hooksFrames.loadDeferredContentStart(options);

		async function setIdleTimeout(delay: number): Promise<void> {
			await setAsyncTimeout("idleTimeout", async () => {
				if (!loadingImages) {
					void clearAsyncTimeout("loadTimeout");
					void clearAsyncTimeout("maxTimeout");
					void lazyLoadEnd(observer, options, cleanupAndResolve);
				} else if (idleTimeoutCalls < MAX_IDLE_TIMEOUT_CALLS) {
					idleTimeoutCalls++;
					void clearAsyncTimeout("idleTimeout");
					await setIdleTimeout(Math.max(500, delay / 2));
				}
			}, delay);
		}

		function onResourceLoad(event: Event & { target: Element }): void {
			const element = event.target;
			element.removeAttribute(helper.LAZY_SRC_ATTRIBUTE_NAME);
			element.removeEventListener("load", onResourceLoad);
		}

		async function onImageLoadEvent(event: CustomEvent): Promise<void> {
			loadingImages = true;
			await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
			await deferLazyLoadEnd(observer, options, cleanupAndResolve);
			if (event.detail) {
				pendingImages.add(event.detail);
			}
		}

		async function onImageLoadedEvent(event: CustomEvent): Promise<void> {
			await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
			await deferLazyLoadEnd(observer, options, cleanupAndResolve);
			pendingImages.delete(event.detail);
			if (!pendingImages.size) {
				await deferLazyLoadEnd(observer, options, cleanupAndResolve);
			}
		}

		function cleanupAndResolve(): void {
			observer.disconnect();
			document.removeEventListener(hooksFrames.LOAD_IMAGE_EVENT, onImageLoadEvent);
			document.removeEventListener(hooksFrames.IMAGE_LOADED_EVENT, onImageLoadedEvent);
			resolve();
		}
	});
}

async function deferLazyLoadEnd(observer: MutationObserver, options: CaptureOptions, resolve: () => void): Promise<void> {
	await setAsyncTimeout("loadTimeout", () => lazyLoadEnd(observer, options, resolve), options.loadDeferredContentMaxIdleTime);
}

// each event pushes the end back, but never past the deadline of the wait
async function deferForceLazyLoadEnd(observer: MutationObserver, options: CaptureOptions, resolve: () => void): Promise<void> {
	const delay = Math.min(options.loadDeferredContentMaxIdleTime * 10, Math.max(waitDeadline - Date.now(), 0));
	await setAsyncTimeout("maxTimeout", async () => {
		await clearAsyncTimeout("loadTimeout");
		await lazyLoadEnd(observer, options, resolve);
	}, delay);
}

async function lazyLoadEnd(observer: MutationObserver, options: CaptureOptions, resolve: () => void): Promise<void> {
	await clearAsyncTimeout("idleTimeout");
	hooksFrames.loadDeferredContentEnd(options);
	await setAsyncTimeout("endTimeout", async () => {
		await clearAsyncTimeout("loadTimeout");
		await clearAsyncTimeout("maxTimeout");
		resolve();
	}, options.loadDeferredContentMaxIdleTime / 2);
	observer.disconnect();
}

async function setAsyncTimeout(type: string, callback: () => unknown, delay: number): Promise<void> {
	if (browser && browser.runtime && browser.runtime.sendMessage) {
		if (!timeouts.get(type) || !timeouts.get(type).pending) {
			const timeoutData = { callback, pending: true };
			timeouts.set(type, timeoutData);
			try {
				await browser.runtime.sendMessage({ method: "singlefile.lazyTimeout.setTimeout", type, delay });
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				setRegularTimeout(type, callback, delay);
			}
			timeoutData.pending = false;
		}
	} else {
		setRegularTimeout(type, callback, delay);
	}
}

function setRegularTimeout(type: string, callback: () => unknown, delay: number): void {
	clearRegularTimeout(type);
	regularTimeouts.set(type, globalThis.setTimeout(callback, delay));
}

async function clearAsyncTimeout(type: string): Promise<void> {
	if (browser && browser.runtime && browser.runtime.sendMessage) {
		try {
			await browser.runtime.sendMessage({ method: "singlefile.lazyTimeout.clearTimeout", type });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			clearRegularTimeout(type);
		}
	} else {
		clearRegularTimeout(type);
	}
}

function clearRegularTimeout(type: string): void {
	const previousTimeoutId = regularTimeouts.get(type);
	regularTimeouts.delete(type);
	if (previousTimeoutId) {
		globalThis.clearTimeout(previousTimeoutId);
	}
}
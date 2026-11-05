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

import type { CaptureOptions, FontFaceData, WorkletData } from "./../../../core/types.ts";

const LOAD_DEFERRED_CONTENT_START_EVENT = "single-file-load-deferred-content-start";
const LOAD_DEFERRED_CONTENT_END_EVENT = "single-file-load-deferred-content-end";
const LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_START_EVENT = "single-file-load-deferred-content-keep-zoom-level-start";
const LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_END_EVENT = "single-file-load-deferred-content-keep-zoom-level-end";
const LOAD_DEFERRED_CONTENT_RESET_ZOOM_LEVEL_EVENT = "single-file-load-deferred-content-keep-zoom-level-reset";
const LOAD_DEFERRED_CONTENT_RESET_EVENT = "single-file-load-deferred-content-reset";
const BLOCK_COOKIES_START_EVENT = "single-file-block-cookies-start";
const BLOCK_COOKIES_END_EVENT = "single-file-block-cookies-end";
const DISPATCH_SCROLL_START_EVENT = "single-file-dispatch-scroll-event-start";
const DISPATCH_SCROLL_END_EVENT = "single-file-dispatch-scroll-event-end";
const BLOCK_STORAGE_START_EVENT = "single-file-block-storage-start";
const BLOCK_STORAGE_END_EVENT = "single-file-block-storage-end";
const LOAD_IMAGE_EVENT = "single-file-load-image";
const IMAGE_LOADED_EVENT = "single-file-image-loaded";
const GET_FONTS_REQUEST_EVENT = "single-file-request-get-fonts";
const GET_FONTS_RESPONSE_EVENT = "single-file-response-get-fonts";
const GET_WORKLETS_REQUEST_EVENT = "single-file-request-get-worklets";
const GET_WORKLETS_RESPONSE_EVENT = "single-file-response-get-worklets";
const GET_STYLESHEET_TEXT_REQUEST_EVENT = "single-file-request-get-stylesheet-text";
const GET_STYLESHEET_TEXT_RESPONSE_EVENT = "single-file-response-get-stylesheet-text";

const CustomEvent = globalThis.CustomEvent;
const document = globalThis.document;
const JSON = globalThis.JSON;

export {
	getFontsData,
	getWorkletsData,
	getStylesheetText,
	loadDeferredContentStart,
	loadDeferredContentEnd,
	loadDeferredContentResetZoomLevel,
	LOAD_IMAGE_EVENT,
	IMAGE_LOADED_EVENT
};

// the fonts and the worklets are recorded in the page world of each document, which is asked for them
// only when a capture needs them, so nothing in this world has to listen to the page before
function getFontsData(doc: Document = document): FontFaceData[] {
	return requestPageData(doc, GET_FONTS_REQUEST_EVENT, GET_FONTS_RESPONSE_EVENT);
}

function getWorkletsData(doc: Document = document): WorkletData[] {
	return requestPageData(doc, GET_WORKLETS_REQUEST_EVENT, GET_WORKLETS_RESPONSE_EVENT);
}

// the page world answers with objects rather than JSON, which it would build with the page's own
// prototypes, and they are copied here
function requestPageData<T>(doc: Document, requestEventName: string, responseEventName: string): T[] {
	let data: T[] = [];
	if (doc && typeof doc.dispatchEvent == "function") {
		const onResponse = (event: CustomEvent<T[]>) => {
			try {
				data = Array.from(event.detail || [], item => Object.assign({}, item));
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		};
		doc.addEventListener(responseEventName, onResponse);
		try {
			doc.dispatchEvent(new CustomEvent(requestEventName));
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		doc.removeEventListener(responseEventName, onResponse);
	}
	return data;
}

// the text of the stylesheet of a style element as the page world writes it, which keeps the rules the
// page inserted as it wrote them where their cssText loses a value, or undefined without the hooks
function getStylesheetText(element: HTMLStyleElement): string {
	let text;
	const onResponse = event => {
		if (typeof event.detail == "string") {
			text = event.detail;
		}
	};
	element.addEventListener(GET_STYLESHEET_TEXT_RESPONSE_EVENT, onResponse);
	try {
		element.dispatchEvent(new CustomEvent(GET_STYLESHEET_TEXT_REQUEST_EVENT, { bubbles: true }));
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	element.removeEventListener(GET_STYLESHEET_TEXT_RESPONSE_EVENT, onResponse);
	return text;
}

function loadDeferredContentStart(options: CaptureOptions): void {
	if (options.loadDeferredContentBlockCookies) {
		document.dispatchEvent(new CustomEvent(BLOCK_COOKIES_START_EVENT));
	}
	if (options.loadDeferredContentBlockStorage) {
		document.dispatchEvent(new CustomEvent(BLOCK_STORAGE_START_EVENT));
	}
	if (options.loadDeferredContentDispatchScrollEvent) {
		document.dispatchEvent(new CustomEvent(DISPATCH_SCROLL_START_EVENT));
	}
	const detail = JSON.stringify({ minZoomFactor: options.loadDeferredContentMinZoomFactor, keepEmulatedScreenSize: Boolean(options.loadDeferredContentKeepEmulatedScreenSize) });
	if (options.loadDeferredContentKeepZoomLevel) {
		document.dispatchEvent(new CustomEvent(LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_START_EVENT, { detail }));
	} else {
		document.dispatchEvent(new CustomEvent(LOAD_DEFERRED_CONTENT_START_EVENT, { detail }));
	}
}

function loadDeferredContentEnd(options: CaptureOptions): void {
	if (options.loadDeferredContentBlockCookies) {
		document.dispatchEvent(new CustomEvent(BLOCK_COOKIES_END_EVENT));
	}
	if (options.loadDeferredContentBlockStorage) {
		document.dispatchEvent(new CustomEvent(BLOCK_STORAGE_END_EVENT));
	}
	if (options.loadDeferredContentDispatchScrollEvent) {
		document.dispatchEvent(new CustomEvent(DISPATCH_SCROLL_END_EVENT));
	}
	const detail = getScreenSizeDetail(options);
	if (options.loadDeferredContentKeepZoomLevel) {
		document.dispatchEvent(new CustomEvent(LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_END_EVENT, { detail }));
	} else {
		document.dispatchEvent(new CustomEvent(LOAD_DEFERRED_CONTENT_END_EVENT, { detail }));
	}
}

function loadDeferredContentResetZoomLevel(options: CaptureOptions): void {
	const detail = getScreenSizeDetail(options);
	if (options.loadDeferredContentKeepZoomLevel) {
		document.dispatchEvent(new CustomEvent(LOAD_DEFERRED_CONTENT_RESET_ZOOM_LEVEL_EVENT, { detail }));
	} else {
		document.dispatchEvent(new CustomEvent(LOAD_DEFERRED_CONTENT_RESET_EVENT, { detail }));
	}
}

function getScreenSizeDetail(options: CaptureOptions): string {
	return JSON.stringify({ keepEmulatedScreenSize: Boolean(options.loadDeferredContentKeepEmulatedScreenSize) });
}
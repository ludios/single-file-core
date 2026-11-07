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

(() => {

	const LOAD_DEFERRED_CONTENT_START_EVENT = "single-file-load-deferred-content-start";
	const LOAD_DEFERRED_CONTENT_END_EVENT = "single-file-load-deferred-content-end";
	const LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_START_EVENT = "single-file-load-deferred-content-keep-zoom-level-start";
	const LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_END_EVENT = "single-file-load-deferred-content-keep-zoom-level-end";
	const LOAD_DEFERRED_CONTENT_RESET_ZOOM_LEVEL_EVENT = "single-file-load-deferred-content-keep-zoom-level-reset";
	const LOAD_DEFERRED_CONTENT_RESET_EVENT = "single-file-load-deferred-content-reset";
	const BLOCK_COOKIES_START_EVENT = "single-file-block-cookies-start";
	const BLOCK_COOKIES_END_EVENT = "single-file-block-cookies-end";
	const BLOCK_STORAGE_START_EVENT = "single-file-block-storage-start";
	const BLOCK_STORAGE_END_EVENT = "single-file-block-storage-end";
	const DISPATCH_SCROLL_START_EVENT = "single-file-dispatch-scroll-event-start";
	const DISPATCH_SCROLL_END_EVENT = "single-file-dispatch-scroll-event-end";
	const LAZY_LOAD_ATTRIBUTE = "single-file-lazy-load";
	const LOAD_IMAGE_EVENT = "single-file-load-image";
	const IMAGE_LOADED_EVENT = "single-file-image-loaded";
	const FETCH_SUPPORTED_REQUEST_EVENT = "single-file-request-fetch-supported";
	const FETCH_SUPPORTED_RESPONSE_EVENT = "single-file-response-fetch-supported";
	const FETCH_REQUEST_EVENT = "single-file-request-fetch";
	const FETCH_RESPONSE_EVENT = "single-file-response-fetch";
	const GET_ADOPTED_STYLESHEETS_REQUEST_EVENT = "single-file-request-get-adopted-stylesheets";
	const UNREGISTER_GET_ADOPTED_STYLESHEETS_REQUEST_EVENT = "single-file-unregister-request-get-adopted-stylesheets";
	const GET_ADOPTED_STYLESHEETS_RESPONSE_EVENT = "single-file-response-get-adopted-stylesheets";
	const CLEAR_ADOPTED_STYLESHEETS_CACHE_EVENT = "single-file-clear-adopted-stylesheets-cache";
	const GET_STYLESHEET_TEXT_REQUEST_EVENT = "single-file-request-get-stylesheet-text";
	const GET_STYLESHEET_TEXT_RESPONSE_EVENT = "single-file-response-get-stylesheet-text";
	const GET_FONTS_REQUEST_EVENT = "single-file-request-get-fonts";
	const GET_FONTS_RESPONSE_EVENT = "single-file-response-get-fonts";
	const GET_WORKLETS_REQUEST_EVENT = "single-file-request-get-worklets";
	const GET_WORKLETS_RESPONSE_EVENT = "single-file-response-get-worklets";
	const BOOTSTRAP_EVENT = "single-file-bootstrap";
	const DOCUMENT_OPEN_EVENT = "single-file-document-open";
	const DOCUMENT_OPEN_METHOD_NAMES = ["open", "write", "writeln"];
	const FONT_STYLE_PROPERTIES = {
		family: "font-family",
		ascentOverride: "ascent-override",
		descentOverride: "descent-override",
		display: "font-display",
		featureSettings: "font-feature-settings",
		lineGapOverride: "line-gap-override",
		sizeAdjust: "size-adjust",
		stretch: "font-stretch",
		style: "font-style",
		unicodeRange: "unicode-range",
		variationSettings: "font-variation-settings",
		weight: "font-weight"
	};
	const FONT_FACE_DEFAULT_VALUES = {
		ascentOverride: "normal",
		descentOverride: "normal",
		display: "auto",
		featureSettings: "normal",
		lineGapOverride: "normal",
		sizeAdjust: "100%",
		stretch: "normal",
		style: "normal",
		unicodeRange: "u+0-10ffff",
		variationSettings: "normal",
		weight: "normal"
	};

	const fetch = globalThis.fetch.bind(globalThis);
	const CustomEvent = globalThis.CustomEvent;
	const document = globalThis.document;
	const screen: any = globalThis.screen;
	const Element = globalThis.Element;
	const UIEvent = globalThis.UIEvent;
	const Event = globalThis.Event;
	const Uint8Array = globalThis.Uint8Array;
	const btoa = globalThis.btoa;
	const JSON = globalThis.JSON;
	const URL = globalThis.URL;
	const CSSStyleSheet = globalThis.CSSStyleSheet;
	const ArrayBuffer = globalThis.ArrayBuffer;
	const WeakRef = globalThis.WeakRef;
	const FinalizationRegistry = globalThis.FinalizationRegistry;
	const queueMicrotask = globalThis.queueMicrotask;
	const DOMRect = globalThis.DOMRect;

	// the observers and their targets are referenced weakly, so recording what a page observes does
	// not keep alive an observer or a target the page has dropped
	const observers = new Set<WeakRef<IntersectionObserver>>();
	const observersData = new WeakMap();
	const fontFaces = new Map();
	const worklets = new Map();

	let dispatchScrollEvent;
	let adoptedStylesheetsData = new WeakMap();
	let adoptedStylesheetsTexts = new WeakMap();
	// the text the page gave insertRule for each rule it inserted, since the cssText of a rule loses
	// the value of a shorthand pending a var() substitution once one of its longhands is set apart:
	// "margin: var(--m); margin-left: 5px" serializes with an empty margin-top
	const insertedRulesTexts = new WeakMap<CSSRule, string>();
	// a longhand pending a substitution serializes with an empty value
	const LOSSY_CSS_TEXT = /:\s*;/;
	let scratchStylesheet: CSSStyleSheet;
	const shadowRootsData = new WeakMap<Element, ShadowRoot>();

	init();
	hookDocumentOpen();

	function init(): void {
		document.addEventListener(LOAD_DEFERRED_CONTENT_START_EVENT, onLoadDeferredContentStart);
		document.addEventListener(LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_START_EVENT, onLoadDeferredContentKeepZoomLevelStart);
		document.addEventListener(LOAD_DEFERRED_CONTENT_END_EVENT, onLoadDeferredContentEnd);
		document.addEventListener(LOAD_DEFERRED_CONTENT_KEEP_ZOOM_LEVEL_END_EVENT, onLoadDeferredContentKeepZoomLevelEnd);
		document.addEventListener(LOAD_DEFERRED_CONTENT_RESET_EVENT, onLoadDeferredContentReset);
		document.addEventListener(LOAD_DEFERRED_CONTENT_RESET_ZOOM_LEVEL_EVENT, onLoadDeferredContentResetZoomLevel);
		document.addEventListener(DISPATCH_SCROLL_START_EVENT, onDispatchScrollStart);
		document.addEventListener(DISPATCH_SCROLL_END_EVENT, onDispatchScrollEnd);
		document.addEventListener(BLOCK_COOKIES_START_EVENT, onBlockCookiesStart);
		document.addEventListener(BLOCK_COOKIES_END_EVENT, onBlockCookiesEnd);
		document.addEventListener(BLOCK_STORAGE_START_EVENT, onBlockStorageStart);
		document.addEventListener(BLOCK_STORAGE_END_EVENT, onBlockStorageEnd);
		document.addEventListener(FETCH_SUPPORTED_REQUEST_EVENT, onFetchSupportedRequest);
		document.addEventListener(FETCH_REQUEST_EVENT, onFetchRequest);
		document.addEventListener(GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, getAdoptedStylesheetsListener);
		document.addEventListener(CLEAR_ADOPTED_STYLESHEETS_CACHE_EVENT, clearAdoptedStylesheetsCache);
		document.addEventListener(GET_STYLESHEET_TEXT_REQUEST_EVENT, onGetStylesheetTextRequest);
		document.addEventListener(GET_FONTS_REQUEST_EVENT, onGetFontsRequest);
		document.addEventListener(GET_WORKLETS_REQUEST_EVENT, onGetWorkletsRequest);
		document.addEventListener(BOOTSTRAP_EVENT, onBootstrap);
		document.addEventListener(DOCUMENT_OPEN_EVENT, onDocumentOpen);
	}

	function onDocumentOpen(): void {
		queueMicrotask(init);
	}

	// opening a document removes every listener of the document and of the window. open() always
	// does it, and write() and writeln() do it when the document is not being parsed, so these calls
	// are announced on the document they open, to the listeners of every world, which add themselves
	// back once the call has returned, rather than observing the document until a capture needs them
	function hookDocumentOpen(): void {
		DOCUMENT_OPEN_METHOD_NAMES.forEach(methodName => {
			let prototype = Object.getPrototypeOf(document);
			while (prototype && !Object.prototype.hasOwnProperty.call(prototype, methodName)) {
				prototype = Object.getPrototypeOf(prototype);
			}
			if (prototype) {
				hookMethod(prototype, methodName, function (method, args) {
					if (methodName == "open" || this.readyState != "loading" || !this.currentScript) {
						try {
							this.dispatchEvent(new CustomEvent(DOCUMENT_OPEN_EVENT));
							// eslint-disable-next-line no-unused-vars
						} catch (error) {
							// ignored
						}
					}
					return method.apply(this, args);
				});
			}
		});
	}

	function hookMethod(target: any, methodName: string, hook: (method: Function, args: IArguments) => unknown): void {
		const method = target[methodName];
		if (typeof method == "function") {
			target[methodName] = function () {
				try {
					return hook.call(this, method, arguments);
				} catch (error) {
					error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
					throw error;
				}
			};
			target[methodName].toString = function () { return "function " + methodName + "() { [native code] }"; };
			setFunctionName(target[methodName], methodName);
			Object.defineProperty(target[methodName], "length", { value: method.length, configurable: true });
		}
	}

	function onLoadDeferredContentStart(event: CustomEvent): void {
		loadDeferredContentStart(false, getMinZoomFactor(event), getKeepEmulatedScreenSize(event));
	}

	function onLoadDeferredContentKeepZoomLevelStart(event: CustomEvent): void {
		loadDeferredContentStart(true, getMinZoomFactor(event), getKeepEmulatedScreenSize(event));
	}

	function getMinZoomFactor(event: CustomEvent): number {
		try {
			const { minZoomFactor } = JSON.parse(event.detail);
			return minZoomFactor > 0 && minZoomFactor <= 1 ? minZoomFactor : 0;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			return 0;
		}
	}

	function getKeepEmulatedScreenSize(event: CustomEvent): boolean {
		try {
			const { keepEmulatedScreenSize } = JSON.parse(event.detail);
			return Boolean(keepEmulatedScreenSize);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			return false;
		}
	}

	function onLoadDeferredContentEnd(event: CustomEvent): void {
		loadDeferredContentEnd(false, getKeepEmulatedScreenSize(event));
	}

	function onLoadDeferredContentKeepZoomLevelEnd(event: CustomEvent): void {
		loadDeferredContentEnd(true, getKeepEmulatedScreenSize(event));
	}

	function onLoadDeferredContentReset(event: CustomEvent): void {
		if (getKeepEmulatedScreenSize(event)) {
			const minHeight = document.documentElement.style.getPropertyValue("-sf-min-height");
			const minHeightPriority = document.documentElement.style.getPropertyPriority("-sf-min-height");
			document.documentElement.style.setProperty("min-height", minHeight, minHeightPriority);
			document.documentElement.style.removeProperty("-sf-transform");
			document.documentElement.style.removeProperty("-sf-transform-origin");
			document.documentElement.style.removeProperty("-sf-min-height");
			resetScreenSize();
			dispatchResizeEvent();
		} else {
			resetScreenSize();
		}
	}

	function onLoadDeferredContentResetZoomLevel(): void {
		const transform = document.documentElement.style.getPropertyValue("-sf-transform");
		const transformPriority = document.documentElement.style.getPropertyPriority("-sf-transform");
		const transformOrigin = document.documentElement.style.getPropertyValue("-sf-transform-origin");
		const transformOriginPriority = document.documentElement.style.getPropertyPriority("-sf-transform-origin");
		const minHeight = document.documentElement.style.getPropertyValue("-sf-min-height");
		const minHeightPriority = document.documentElement.style.getPropertyPriority("-sf-min-height");
		document.documentElement.style.setProperty("transform", transform, transformPriority);
		document.documentElement.style.setProperty("transform-origin", transformOrigin, transformOriginPriority);
		document.documentElement.style.setProperty("min-height", minHeight, minHeightPriority);
		document.documentElement.style.removeProperty("-sf-transform");
		document.documentElement.style.removeProperty("-sf-transform-origin");
		document.documentElement.style.removeProperty("-sf-min-height");
		if (globalThis._singleFile_getBoundingClientRect) {
			Element.prototype.getBoundingClientRect = globalThis._singleFile_getBoundingClientRect;
			delete globalThis._singleFile_getBoundingClientRect;
		}
		resetScreenSize();
	}

	function onDispatchScrollStart(): void {
		dispatchScrollEvent = true;
	}

	function onDispatchScrollEnd(): void {
		dispatchScrollEvent = false;
	}

	function onBlockCookiesStart(): void {
		try {
			(document as any).__defineGetter__("cookie", () => { throw new Error("document.cookie temporary blocked by SingleFile"); });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}

	function onBlockCookiesEnd(): void {
		delete document.cookie;
	}

	function onBlockStorageStart(): void {
		if (!("_singleFile_localStorage" in globalThis)) {
			globalThis._singleFile_localStorage = globalThis.localStorage;
			globalThis.__defineGetter__("localStorage", () => { throw new Error("localStorage temporary blocked by SingleFile"); });
		}
		if (!("_singleFile_indexedDB" in globalThis)) {
			globalThis._singleFile_indexedDB = globalThis.indexedDB;
			globalThis.__defineGetter__("indexedDB", () => { throw new Error("indexedDB temporary blocked by SingleFile"); });
		}
	}

	function onBlockStorageEnd(): void {
		if ("_singleFile_localStorage" in globalThis) {
			delete globalThis.localStorage;
			globalThis.localStorage = globalThis._singleFile_localStorage;
			delete globalThis._singleFile_localStorage;
		}
		if ("_singleFile_indexedDB" in globalThis) {
			delete globalThis.indexedDB;
			globalThis.indexedDB = globalThis._singleFile_indexedDB;
			delete globalThis._singleFile_indexedDB;
		}
	}

	function onFetchSupportedRequest(): void {
		document.dispatchEvent(new CustomEvent(FETCH_SUPPORTED_RESPONSE_EVENT));
	}

	async function onFetchRequest(event: CustomEvent): Promise<void> {
		const { url, options } = JSON.parse(event.detail);
		let detail;
		try {
			const response = await fetch(url, options);
			detail = { url, response: await response.arrayBuffer(), headers: [...response.headers], status: response.status };
		} catch (error) {
			detail = { url, error: error && (error.message || error.toString()) };
		}
		document.dispatchEvent(new CustomEvent(FETCH_RESPONSE_EVENT, { detail }));
	}

	function onBootstrap(event: CustomEvent): void {
		try {
			if (globalThis.bootstrap && event.detail.data) {
				globalThis.bootstrap(event.detail.data);
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}

	function loadDeferredContentStart(keepZoomLevel: boolean, minZoomFactor: number, keepEmulatedScreenSize: boolean): void {
		const scrollingElement: any = document.scrollingElement || document.documentElement;
		const clientHeight = scrollingElement.clientHeight;
		const clientWidth = scrollingElement.clientWidth;
		const maxScrollY = Math.max(scrollingElement.scrollHeight - clientHeight, clientHeight);
		const maxScrollX = Math.max(scrollingElement.scrollWidth - clientWidth, clientWidth);
		document.querySelectorAll<HTMLImageElement | HTMLIFrameElement>("[loading=lazy]").forEach(element => {
			element.loading = "eager";
			element.setAttribute(LAZY_LOAD_ATTRIBUTE, "");
		});
		scrollingElement.__defineGetter__("clientHeight", () => maxScrollY);
		scrollingElement.__defineGetter__("clientWidth", () => maxScrollX);
		screen.__defineGetter__("height", () => maxScrollY);
		screen.__defineGetter__("width", () => maxScrollX);
		globalThis._singleFile_innerHeight = globalThis.innerHeight;
		globalThis._singleFile_innerWidth = globalThis.innerWidth;
		globalThis.__defineGetter__("innerHeight", () => maxScrollY);
		globalThis.__defineGetter__("innerWidth", () => maxScrollX);
		if (!keepZoomLevel) {
			if (!globalThis._singleFile_getBoundingClientRect) {
				globalThis._singleFile_getBoundingClientRect = Element.prototype.getBoundingClientRect;
				Element.prototype.getBoundingClientRect = function () {
					const boundingRect = globalThis._singleFile_getBoundingClientRect.call(this);
					if (this == scrollingElement) {
						boundingRect.__defineGetter__("height", () => maxScrollY);
						boundingRect.__defineGetter__("bottom", () => maxScrollY + boundingRect.top);
						boundingRect.__defineGetter__("width", () => maxScrollX);
						boundingRect.__defineGetter__("right", () => maxScrollX + boundingRect.left);
					}
					return boundingRect;
				};
				Element.prototype.getBoundingClientRect.toString = function () { return "function getBoundingClientRect() { [native code] }"; };
				setFunctionName(Element.prototype.getBoundingClientRect, "getBoundingClientRect");
			}
		}
		if (!globalThis._singleFileImage) {
			const NativeImage: any = globalThis.Image;
			globalThis._singleFileImage = NativeImage;
			const ImageWrapper = function Image(): HTMLImageElement {
				const image = new NativeImage(...arguments);
				const result = new NativeImage(...arguments);
				result.__defineSetter__("src", value => {
					image.src = value;
					document.dispatchEvent(new CustomEvent(LOAD_IMAGE_EVENT, { detail: image.src }));
				});
				result.__defineGetter__("src", () => image.src);
				result.__defineSetter__("srcset", value => {
					document.dispatchEvent(new CustomEvent(LOAD_IMAGE_EVENT));
					image.srcset = value;
				});
				result.__defineGetter__("srcset", () => image.srcset);
				result.__defineGetter__("height", () => image.height);
				result.__defineGetter__("width", () => image.width);
				result.__defineGetter__("naturalHeight", () => image.naturalHeight);
				result.__defineGetter__("naturalWidth", () => image.naturalWidth);
				if (image.decode) {
					const decode = function decode(): Promise<void> { return image.decode(); };
					decode.toString = function () { return "function decode() { [native code] }"; };
					setFunctionName(decode, "decode");
					result.__defineGetter__("decode", () => decode);
				}
				image.onload = image.onloadend = image.onerror = event => {
					document.dispatchEvent(new CustomEvent(IMAGE_LOADED_EVENT, { detail: image.src }));
					result.dispatchEvent(new Event(event.type, event));
				};
				return result;
			};
			ImageWrapper.prototype = NativeImage.prototype;
			ImageWrapper.toString = function () { return "function Image() { [native code] }"; };
			setFunctionName(ImageWrapper, "Image");
			globalThis.__defineGetter__("Image", () => ImageWrapper);
		}
		const verticalZoomFactor = clientHeight / maxScrollY;
		const horizontalZoomFactor = clientWidth / maxScrollX;
		const zoomFactor = Math.max(Math.min(verticalZoomFactor, horizontalZoomFactor), minZoomFactor || 0);
		const scrollPosition = { x: globalThis.scrollX, y: globalThis.scrollY };
		if (zoomFactor < 1) {
			const transform = document.documentElement.style.getPropertyValue("transform");
			const transformPriority = document.documentElement.style.getPropertyPriority("transform");
			const transformOrigin = document.documentElement.style.getPropertyValue("transform-origin");
			const transformOriginPriority = document.documentElement.style.getPropertyPriority("transform-origin");
			const minHeight = document.documentElement.style.getPropertyValue("min-height");
			const minHeightPriority = document.documentElement.style.getPropertyPriority("min-height");
			const horizontalOrigin = horizontalZoomFactor < 1 ? "0" : "50%";
			const translation = "translate(" + (horizontalOrigin == "0" ? scrollPosition.x : 0) + "px, " + scrollPosition.y + "px) ";
			document.documentElement.style.setProperty("transform-origin", horizontalOrigin + " 0 0", "important");
			document.documentElement.style.setProperty("transform", translation + "scale3d(" + zoomFactor + ", " + zoomFactor + ", 1)", "important");
			document.documentElement.style.setProperty("min-height", (100 / zoomFactor) + "vh", "important");
			if (keepZoomLevel && !globalThis._singleFile_getBoundingClientRect) {
				const originX = horizontalOrigin == "0" ? 0 : document.documentElement.offsetWidth / 2;
				const translationX = horizontalOrigin == "0" ? scrollPosition.x : 0;
				const translationY = scrollPosition.y;
				globalThis._singleFile_getBoundingClientRect = Element.prototype.getBoundingClientRect;
				Element.prototype.getBoundingClientRect = function () {
					const boundingRect = globalThis._singleFile_getBoundingClientRect.call(this);
					const x = originX + (boundingRect.x + globalThis.scrollX - originX - translationX) / zoomFactor - globalThis.scrollX;
					const y = (boundingRect.y + globalThis.scrollY - translationY) / zoomFactor - globalThis.scrollY;
					return new DOMRect(x, y, boundingRect.width / zoomFactor, boundingRect.height / zoomFactor);
				};
				Element.prototype.getBoundingClientRect.toString = function () { return "function getBoundingClientRect() { [native code] }"; };
				setFunctionName(Element.prototype.getBoundingClientRect, "getBoundingClientRect");
			}
			dispatchResizeEvent();
			if (keepZoomLevel || keepEmulatedScreenSize) {
				document.documentElement.style.setProperty("-sf-transform", transform, transformPriority);
				document.documentElement.style.setProperty("-sf-transform-origin", transformOrigin, transformOriginPriority);
				document.documentElement.style.setProperty("-sf-min-height", minHeight, minHeightPriority);
			}
			if (!keepZoomLevel) {
				document.documentElement.style.setProperty("transform", transform, transformPriority);
				document.documentElement.style.setProperty("transform-origin", transformOrigin, transformOriginPriority);
				if (!keepEmulatedScreenSize) {
					document.documentElement.style.setProperty("min-height", minHeight, minHeightPriority);
				}
			}
		}
		if (!keepZoomLevel) {
			dispatchResizeEvent();
			const docBoundingRect = scrollingElement.getBoundingClientRect();
			if (globalThis.window == globalThis.window.top) {
				[...observers].forEach(observerReference => {
					const intersectionObserver = observerReference.deref();
					const observer = intersectionObserver && observersData.get(intersectionObserver);
					const targetElements = observer ? [...observer.targetElements].map(targetReference => targetReference.deref()).filter(targetElement => targetElement) : [];
					if (targetElements.length) {
						const getBoundingClientRectDefined = observer.options && observer.options.root && observer.options.root.getBoundingClientRect;
						const rootBoundingRect = getBoundingClientRectDefined && observer.options.root.getBoundingClientRect();
						const params = targetElements.map(target => {
							const boundingClientRect = target.getBoundingClientRect();
							const isIntersecting = true;
							const intersectionRatio = 1;
							const rootBounds = getBoundingClientRectDefined ? rootBoundingRect : docBoundingRect;
							const time = 0;
							return { target, intersectionRatio, boundingClientRect, intersectionRect: boundingClientRect, isIntersecting, rootBounds, time };
						}).filter(params => params.boundingClientRect.width && params.boundingClientRect.height > 1);
						if (params.length) {
							observer.callback.call(intersectionObserver, params, intersectionObserver);
						}
					}
				});
			}
		}
	}

	function loadDeferredContentEnd(keepZoomLevel: boolean, keepEmulatedScreenSize: boolean): void {
		document.querySelectorAll<HTMLImageElement | HTMLIFrameElement>("[" + LAZY_LOAD_ATTRIBUTE + "]").forEach(element => {
			element.loading = "lazy";
			element.removeAttribute(LAZY_LOAD_ATTRIBUTE);
		});
		if (!keepZoomLevel) {
			if (globalThis._singleFile_getBoundingClientRect) {
				Element.prototype.getBoundingClientRect = globalThis._singleFile_getBoundingClientRect;
				delete globalThis._singleFile_getBoundingClientRect;
			}
		}
		if (globalThis._singleFileImage) {
			delete globalThis.Image;
			globalThis.Image = globalThis._singleFileImage;
			delete globalThis._singleFileImage;
		}
		if (!keepZoomLevel) {
			if (!keepEmulatedScreenSize) {
				resetScreenSize();
			}
			dispatchResizeEvent();
		}
	}

	function resetScreenSize(): void {
		const scrollingElement: any = document.scrollingElement || document.documentElement;
		if (globalThis._singleFile_innerHeight != null) {
			delete globalThis.innerHeight;
			globalThis.innerHeight = globalThis._singleFile_innerHeight;
			delete globalThis._singleFile_innerHeight;
		}
		if (globalThis._singleFile_innerWidth != null) {
			delete globalThis.innerWidth;
			globalThis.innerWidth = globalThis._singleFile_innerWidth;
			delete globalThis._singleFile_innerWidth;
		}
		delete scrollingElement.clientHeight;
		delete scrollingElement.clientWidth;
		delete screen.height;
		delete screen.width;
	}

	if (globalThis.CSS && (globalThis.CSS as any).paintWorklet && (globalThis.CSS as any).paintWorklet.addModule) {
		const addModule = (globalThis.CSS as any).paintWorklet.addModule;
		(globalThis.CSS as any).paintWorklet.addModule = function (moduleURL) {
			try {
				const result = addModule.apply((globalThis.CSS as any).paintWorklet, arguments);
				const options = arguments[1];
				moduleURL = new URL(moduleURL, document.baseURI).href;
				worklets.set(moduleURL, { moduleURL, options });
				return result;
			} catch (error) {
				error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
				throw error;
			}
		};
		(globalThis.CSS as any).paintWorklet.addModule.toString = function () { return "function addModule() { [native code] }"; };
		setFunctionName((globalThis.CSS as any).paintWorklet.addModule, "addModule");
	}

	if (globalThis.FontFace) {
		const origFontFace = globalThis.FontFace;
		globalThis.FontFace = function FontFace(family: string, source: string | BufferSource, ...args: any[]): FontFace {
			try {
				if (!new.target) {
					return (origFontFace as any)();
				}
				const fontFace = Reflect.construct(origFontFace, [family, source, ...args], new.target);
				addFontFace(fontFace, source);
				return fontFace;
			} catch (error) {
				error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
				throw error;
			}
		} as any;
		globalThis.FontFace.prototype = origFontFace.prototype;
		globalThis.FontFace.toString = function () { return "function FontFace() { [native code] }"; };
		setFunctionName(globalThis.FontFace, "FontFace");
		const deleteFont = document.fonts.delete;
		document.fonts.delete = function (fontFace) {
			try {
				const result = deleteFont.call(document.fonts, fontFace);
				fontFaces.delete(JSON.stringify(getFontDescriptors(fontFace)));
				return result;
			} catch (error) {
				error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
				throw error;
			}
		};
		document.fonts.delete.toString = function () { return "function delete() { [native code] }"; };
		setFunctionName(document.fonts.delete, "delete");
		const clearFonts = document.fonts.clear;
		document.fonts.clear = function () {
			try {
				fontFaces.clear();
				return clearFonts.call(document.fonts);
			} catch (error) {
				error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
				throw error;
			}
		};
		document.fonts.clear.toString = function () { return "function clear() { [native code] }"; };
		setFunctionName(document.fonts.clear, "clear");
	}

	// observers are only recorded here, in the top window, where deferred content is loaded by calling
	// them with every target they observe. The observe(), unobserve() and disconnect() methods are
	// replaced once on the prototype instead of on each instance, and an observer stays recorded when
	// its last target is unobserved, so that the targets it observes later are not missed
	if (globalThis.window == globalThis.top && globalThis.IntersectionObserver && WeakRef && FinalizationRegistry) {
		const origIntersectionObserver = globalThis.IntersectionObserver;
		const intersectionObserverPrototype = origIntersectionObserver.prototype;
		const observersRegistry = new FinalizationRegistry<WeakRef<IntersectionObserver>>(observerReference => observers.delete(observerReference));
		const targetsRegistry = new FinalizationRegistry(({ targetElements, targetReference }) => targetElements.delete(targetReference));
		globalThis.IntersectionObserver = function IntersectionObserver(callback: IntersectionObserverCallback): IntersectionObserver {
			try {
				const intersectionObserver = Reflect.construct(origIntersectionObserver, arguments, new.target || origIntersectionObserver);
				const observerReference = new WeakRef(intersectionObserver);
				observers.add(observerReference);
				observersRegistry.register(intersectionObserver, observerReference);
				observersData.set(intersectionObserver, { callback, options: arguments[1], targetElements: new Set(), targetReferences: new WeakMap() });
				return intersectionObserver;
			} catch (error) {
				error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
				throw error;
			}
		} as any;
		globalThis.IntersectionObserver.prototype = intersectionObserverPrototype;
		globalThis.IntersectionObserver.toString = function () { return "function IntersectionObserver() { [native code] }"; };
		setFunctionName(globalThis.IntersectionObserver, "IntersectionObserver");
		hookIntersectionObserverMethod(intersectionObserverPrototype, "observe", (observer, targetElement) => {
			if (!observer.targetReferences.has(targetElement)) {
				const targetReference = new WeakRef(targetElement);
				observer.targetReferences.set(targetElement, targetReference);
				observer.targetElements.add(targetReference);
				targetsRegistry.register(targetElement, { targetElements: observer.targetElements, targetReference }, targetReference);
			}
		});
		hookIntersectionObserverMethod(intersectionObserverPrototype, "unobserve", (observer, targetElement) => {
			const targetReference = observer.targetReferences.get(targetElement);
			if (targetReference) {
				observer.targetReferences.delete(targetElement);
				observer.targetElements.delete(targetReference);
				targetsRegistry.unregister(targetReference);
			}
		});
		hookIntersectionObserverMethod(intersectionObserverPrototype, "disconnect", observer => {
			observer.targetElements.forEach(targetReference => targetsRegistry.unregister(targetReference));
			observer.targetElements.clear();
			observer.targetReferences = new WeakMap();
		});
	}

	function hookIntersectionObserverMethod(prototype: IntersectionObserver, methodName: string, updateObserver: (observer: any, targetElement: Element) => void): void {
		hookMethod(prototype, methodName, function (method, args) {
			const result = method.apply(this, args);
			const observer = observersData.get(this);
			if (observer) {
				updateObserver(observer, args[0]);
			}
			return result;
		});
	}

	const originalReplaceSync = CSSStyleSheet.prototype.replaceSync;
	CSSStyleSheet.prototype.replaceSync = function (text) {
		try {
			const result = originalReplaceSync.apply(this, [text]);
			adoptedStylesheetsData.set(this, text);
			return result;
		} catch (error) {
			error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
			throw error;
		}
	};
	CSSStyleSheet.prototype.replaceSync.toString = function () { return "function replaceSync() { [native code] }"; };
	setFunctionName(CSSStyleSheet.prototype.replaceSync, "replaceSync");
	const orginalReplace = CSSStyleSheet.prototype.replace;
	CSSStyleSheet.prototype.replace = async function (text) {
		try {
			const result = await orginalReplace.apply(this, [text]);
			adoptedStylesheetsData.set(this, text);
			return result;
		} catch (error) {
			error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
			throw error;
		}
	};
	CSSStyleSheet.prototype.replace.toString = function () { return "function replace() { [native code] }"; };
	setFunctionName(CSSStyleSheet.prototype.replace, "replace");
	const originalInsertRule = CSSStyleSheet.prototype.insertRule;
	CSSStyleSheet.prototype.insertRule = function (rule) {
		try {
			const result = originalInsertRule.apply(this, [rule, arguments[1]]);
			const cssRule = this.cssRules[result];
			if (cssRule && typeof rule == "string") {
				insertedRulesTexts.set(cssRule, rule);
			}
			adoptedStylesheetsData.delete(this);
			adoptedStylesheetsTexts.delete(this);
			return result;
		} catch (error) {
			error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
			throw error;
		}
	};
	CSSStyleSheet.prototype.insertRule.toString = function () { return "function insertRule() { [native code] }"; };
	setFunctionName(CSSStyleSheet.prototype.insertRule, "insertRule");
	const originalDeleteRule = CSSStyleSheet.prototype.deleteRule;
	CSSStyleSheet.prototype.deleteRule = function (index) {
		try {
			const result = originalDeleteRule.apply(this, [index]);
			adoptedStylesheetsData.delete(this);
			adoptedStylesheetsTexts.delete(this);
			return result;
		} catch (error) {
			error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
			throw error;
		}
	};
	CSSStyleSheet.prototype.deleteRule.toString = function () { return "function deleteRule() { [native code] }"; };
	setFunctionName(CSSStyleSheet.prototype.deleteRule, "deleteRule");

	// the listener below is reached through the host element, and a closed shadow root is
	// not reachable from it, so the roots are recorded as they are created
	const originalAttachShadow = Element.prototype.attachShadow;
	Element.prototype.attachShadow = function (init) {
		try {
			const shadowRoot = originalAttachShadow.apply(this, [init]);
			shadowRootsData.set(this, shadowRoot);
			return shadowRoot;
		} catch (error) {
			error.stack = error.message + "\n" + "    \n" + error.stack.trim().split("\n").slice(-1).join("\n");
			throw error;
		}
	};
	Element.prototype.attachShadow.toString = function () { return "function attachShadow() { [native code] }"; };
	setFunctionName(Element.prototype.attachShadow, "attachShadow");

	function getAdoptedStylesheetsListener(event: Event & { target: Element }): void {
		const shadowRoot = event.target.shadowRoot || shadowRootsData.get(event.target);
		event.stopPropagation();
		if (shadowRoot) {
			shadowRoot.addEventListener(GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, getAdoptedStylesheetsListener, { capture: true });
			shadowRoot.addEventListener(UNREGISTER_GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, unregisterGetAdoptedStylesheetsListener, { once: true });
			const adoptedStyleSheets = Array.from(shadowRoot.adoptedStyleSheets).filter(stylesheet => !stylesheet.disabled).map(stylesheet => {
				if (adoptedStylesheetsData.has(stylesheet)) {
					return adoptedStylesheetsData.get(stylesheet);
				} else if (adoptedStylesheetsTexts.has(stylesheet)) {
					return adoptedStylesheetsTexts.get(stylesheet);
				} else {
					const text = getStylesheetText(stylesheet);
					adoptedStylesheetsTexts.set(stylesheet, text);
					return text;
				}
			});
			if (adoptedStyleSheets.length) {
				shadowRoot.dispatchEvent(new CustomEvent(GET_ADOPTED_STYLESHEETS_RESPONSE_EVENT, { detail: { adoptedStyleSheets } }));
			}
		}
	}

	// the root is read from the event rather than captured, so one function serves every shadow root:
	// a closure per root would be a distinct callback each time and would accumulate instead of being
	// the no-op that re-adding an already registered listener is. The capture flag has to be repeated
	// here because it is part of what identifies the listener to remove
	function unregisterGetAdoptedStylesheetsListener(event: Event): void {
		event.currentTarget.removeEventListener(GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, getAdoptedStylesheetsListener, { capture: true });
	}

	function clearAdoptedStylesheetsCache(): void {
		adoptedStylesheetsTexts = new WeakMap();
	}

	function onGetStylesheetTextRequest(event: Event & { target: HTMLStyleElement }): void {
		const stylesheet = event.target.sheet;
		event.stopPropagation();
		if (stylesheet) {
			event.target.dispatchEvent(new CustomEvent(GET_STYLESHEET_TEXT_RESPONSE_EVENT, { detail: getStylesheetText(stylesheet) }));
		}
	}

	// the rules of a stylesheet as their cssText, or as the page inserted them when that text can
	// stand in for it
	function getStylesheetText(stylesheet: CSSStyleSheet): string {
		return Array.from(stylesheet.cssRules).map(cssRule => {
			const cssText = cssRule.cssText;
			const text = insertedRulesTexts.get(cssRule);
			return text !== undefined && LOSSY_CSS_TEXT.test(cssText) && canReplaceCssText(text, cssText) ? text : cssText;
		}).join("\n");
	}

	// whether the text a rule was inserted with, followed by another rule, parses as the rule it
	// became and that other rule: it does not once the page has changed the rule through the CSSOM,
	// nor when the text leaves a block or a comment for the end of the text to close
	function canReplaceCssText(text: string, cssText: string): boolean {
		try {
			scratchStylesheet = scratchStylesheet || new CSSStyleSheet();
			originalReplaceSync.apply(scratchStylesheet, [text + "\n*{}"]);
			return scratchStylesheet.cssRules.length == 2 && scratchStylesheet.cssRules[0].cssText == cssText;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			return false;
		}
	}

	function onGetFontsRequest(): void {
		const fontsData = [...fontFaces.values()].map(fontData => {
			if (fontData.source instanceof Uint8Array) {
				fontData.source = "url(data:application/octet-stream;base64," + getBase64(fontData.source) + ")";
			}
			return Object.assign({}, fontData.descriptors, { src: fontData.source });
		});
		document.dispatchEvent(new CustomEvent(GET_FONTS_RESPONSE_EVENT, { detail: fontsData }));
	}

	function onGetWorkletsRequest(): void {
		document.dispatchEvent(new CustomEvent(GET_WORKLETS_RESPONSE_EVENT, { detail: [...worklets.values()] }));
	}

	// the face is recorded while the page waits for the constructor, so nothing thrown here may reach
	// the page: a detached buffer, for example, cannot be copied
	function addFontFace(fontFace: FontFace, source: string | BufferSource): void {
		try {
			const descriptors = getFontDescriptors(fontFace);
			fontFaces.set(JSON.stringify(descriptors), { descriptors, source: getFontSource(source) });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}

	function getFontDescriptors(fontFace: FontFace): { [property: string]: string } {
		const descriptors = {};
		Object.keys(FONT_STYLE_PROPERTIES).forEach(descriptor => {
			const value = fontFace[descriptor];
			if (typeof value == "string" && value && value.toLowerCase() != FONT_FACE_DEFAULT_VALUES[descriptor]) {
				descriptors[FONT_STYLE_PROPERTIES[descriptor]] = value;
			}
		});
		return descriptors;
	}

	// a binary source is copied when the face is created, because the page can detach or reuse its
	// buffer afterwards, and it is encoded only when a capture asks for it
	function getFontSource(source: string | BufferSource): string | Uint8Array {
		if (ArrayBuffer.isView(source)) {
			return new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice();
		} else if (source instanceof ArrayBuffer || Object.prototype.toString.call(source) == "[object ArrayBuffer]") {
			return new Uint8Array(source as ArrayBuffer).slice();
		} else {
			return source;
		}
	}

	function getBase64(bytes: Uint8Array): string {
		let content = "";
		for (let offset = 0; offset < bytes.length; offset += 8192) {
			content += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
		}
		return btoa(content);
	}

	function setFunctionName(fn: Function, name: string): void {
		Object.defineProperty(fn, "name", { value: name, configurable: true });
	}

	function dispatchResizeEvent(): void {
		try {
			globalThis.dispatchEvent(new UIEvent("resize"));
			if (dispatchScrollEvent) {
				globalThis.dispatchEvent(new UIEvent("scroll"));
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}

})();
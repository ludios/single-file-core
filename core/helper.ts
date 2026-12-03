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

import * as cssUnescape from "./../vendor/css-unescape.js";
import * as srcsetParser from "./../vendor/html-srcset-parser.js";
import * as sha from "./lib/sha.ts";
import type { CssNode, List, Url } from "./../vendor/css-tree.js";
import type { SrcsetCandidate } from "./../vendor/html-srcset-parser.js";
import type { CanvasInfo, CaptureOptions, DocData, FontFaceData, ImageInfo, KeptImage, ManifestData, ManifestTiming, ShadowRootInfo, StylesheetInfo, StylesheetKey, Stylesheets, UsedFont, UsedFontCharactersData, VideoInfo, WorkletData } from "./types.ts";
import * as hooksFrames from "./../processors/hooks/content/content-hooks-frames.ts";
import * as infobar from "./infobar.ts";
import {
	SINGLE_FILE_PREFIX,
	COMMENT_HEADER,
	WAIT_FOR_USERSCRIPT_PROPERTY_NAME,
	MESSAGE_PREFIX,
	NO_SCRIPT_PROPERTY_NAME,
	NESTING_TRACK_ID_ATTRIBUTE_NAME
} from "./constants.ts";
import {
	getValidFilename,
	DEFAULT_REPLACED_CHARACTERS,
	DEFAULT_REPLACEMENT_CHARACTER,
	DEFAULT_REPLACEMENT_CHARACTERS
} from "./filename.ts";

const ON_BEFORE_CAPTURE_EVENT_NAME = SINGLE_FILE_PREFIX + "on-before-capture";
const ON_AFTER_CAPTURE_EVENT_NAME = SINGLE_FILE_PREFIX + "on-after-capture";
const GET_ADOPTED_STYLESHEETS_REQUEST_EVENT = SINGLE_FILE_PREFIX + "request-get-adopted-stylesheets";
const GET_ADOPTED_STYLESHEETS_RESPONSE_EVENT = SINGLE_FILE_PREFIX + "response-get-adopted-stylesheets";
const UNREGISTER_GET_ADOPTED_STYLESHEETS_REQUEST_EVENT = SINGLE_FILE_PREFIX + "unregister-request-get-adopted-stylesheets";
const CLEAR_ADOPTED_STYLESHEETS_CACHE_EVENT = SINGLE_FILE_PREFIX + "clear-adopted-stylesheets-cache";
const ON_INIT_USERSCRIPT_EVENT = SINGLE_FILE_PREFIX + "user-script-init";
const REMOVED_CONTENT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "removed-content";
const HIDDEN_CONTENT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "hidden-content";
const KEPT_CONTENT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "kept-content";
const HIDDEN_FRAME_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "hidden-frame";
const PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "preserved-space-element";
const SHADOW_ROOT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "shadow-root-element";
const SLOT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "slot";
const ASSIGNED_SLOT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "assigned-slot";
const ASSIGNED_SLOT_SEPARATOR = ".";
const WIN_ID_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "win-id";
const IMAGE_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "image";
const POSTER_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "poster";
const VIDEO_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "video";
const CANVAS_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "canvas";
const STYLE_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "movable-style";
const INPUT_VALUE_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "input-value";
const INPUT_CHECKED_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "input-checked";
const LAZY_SRC_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "lazy-loaded-src";
const STYLESHEET_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "stylesheet";
const LINK_STYLESHEET_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "link-stylesheet";
const DISABLED_STYLESHEET_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "disabled-stylesheet";
const APPLIED_STYLESHEET_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "applied-stylesheet";
const DISABLED_NOSCRIPT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "disabled-noscript";
const SELECTED_CONTENT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "selected-content";
const SELECTED_TEXT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "selected-text";
const INVALID_ELEMENT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "invalid-element";
const ASYNC_SCRIPT_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "async-script";
const CUSTOM_STYLESHEET_ATTRIBUTE_NAME = "data-" + SINGLE_FILE_PREFIX + "custom-stylesheet";
const DARK_READER_STYLESHEET_MARKER = "#__darkreader";
const FLOW_ELEMENTS_SELECTOR = "*:not(base):not(link):not(meta):not(noscript):not(script):not(style):not(template):not(title)";
const KEPT_TAG_NAMES = ["NOSCRIPT", "DISABLED-NOSCRIPT", "META", "LINK", "STYLE", "TITLE", "TEMPLATE", "SOURCE", "OBJECT", "SCRIPT", "HEAD", "BODY"];
const INVOKABLE_ELEMENTS_SELECTOR = "[popover][id], dialog[id]";
const INVOKER_ATTRIBUTE_NAMES = ["popovertarget", "commandfor"];
const INVOKERS_SELECTOR = INVOKER_ATTRIBUTE_NAMES.map(attributeName => "[" + attributeName + "]").join(",");
const IGNORED_TAG_NAMES = ["SCRIPT", "NOSCRIPT", "META", "LINK", "TEMPLATE"];
// the properties by which a box of no size that shows nothing still acts on the page: as the anchor
// of positioned elements, or as a step of a counter the text shows
const BOX_EFFECT_PROPERTIES = ["anchor-name", "counter-increment", "counter-reset", "counter-set"];
const ROOT_PSEUDO_ELEMENT_NAMES = [":before", ":after"];
const BLOCK_CONTAINER_DISPLAY_VALUES = ["block", "flow-root", "list-item", "inline-block", "table-cell", "table-caption"];
const BLOCK_LEVEL_DISPLAY_VALUES = ["block", "flow-root", "list-item", "flex", "grid", "table"];
const REGEXP_SIMPLE_QUOTES_STRING = /^'(.*?)'$/;
const REGEXP_DOUBLE_QUOTES_STRING = /^"(.*?)"$/;
const FONT_WEIGHTS = {
	regular: "400",
	normal: "400",
	bold: "700",
	bolder: "700",
	lighter: "100"
};
const FONT_STRETCHES = {
	"ultra-condensed": "50%",
	"extra-condensed": "62.5%",
	"condensed": "75%",
	"semi-condensed": "87.5%",
	"normal": "100%",
	"semi-expanded": "112.5%",
	"expanded": "125%",
	"extra-expanded": "150%",
	"ultra-expanded": "200%"
};
const COMMENT_HEADER_LEGACY = "Archive processed by SingleFile";
const ELEMENT_NODE_TYPE = 1;
const TEXT_NODE_TYPE = 3;
const DOCUMENT_NODE_TYPE = 9;
const REGEXP_QUOTED_STRING = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
const REGEXP_GENERATED_CONTENT_IMAGE = /(url|image-set|-webkit-image-set|linear-gradient|radial-gradient|conic-gradient)\([^)]*\)/g;
const REGEXP_BACKSLASH = /\\/;
const REGEXP_TEXT_TRANSFORM_SEPARATOR = /\s+/;
const MARKER_SUFFIX = ". ";
const COUNTER_STYLE_CHARACTERS = {
	"none": "",
	"disc": "",
	"circle": "",
	"square": "",
	"disclosure-open": "",
	"disclosure-closed": "",
	"decimal": "0123456789",
	"decimal-leading-zero": "0123456789",
	"lower-alpha": "abcdefghijklmnopqrstuvwxyz",
	"lower-latin": "abcdefghijklmnopqrstuvwxyz",
	"upper-alpha": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
	"upper-latin": "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
	"lower-roman": "ivxlcdm",
	"upper-roman": "IVXLCDM",
	"lower-greek": "αβγδεζηθικλμνξοπρστυφχψω"
};
const REGEXP_INFINITE_FEATURE_VALUE = /(\(\s*[a-z-]+\s*(?::|<=?|>=?|=)\s*)(-?)infinity\s*\*\s*1([a-z%]+)/gi;
const MAX_FINITE_FEATURE_VALUE = "3.40282e38";
// what a counter style falls back to outside its range, decimal, and the sign of a negative value
const COUNTER_FALLBACK_CHARACTERS = "0123456789-";
// the bullets of a password field: Chrome and Safari draw the first, Firefox the second
const PASSWORD_MASK_CHARACTERS = "•●";
const FULL_WIDTH_OFFSET = 0xFEE0;
const FULL_WIDTH_SPACE = "　";
const SINGLE_FILE_UI_ELEMENT_CLASS = "single-file-ui-element";
const INFOBAR_TAGNAME = infobar.INFOBAR_TAGNAME;
const EMPTY_RESOURCE = "data:,";
const POSTER_CONTENT_TYPES = ["image/webp", "image/jpeg"];
const POSTER_QUALITY = 0.8;
const NESTING_START_MARKER = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-start ";
const NESTING_END_MARKER = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-end ";
const NESTING_RECREATED_ATTRIBUTE_NAME = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-recreated";
const NESTING_SHADOW_ROOT_TRACK_ID_PREFIX = "s";
const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const RAW_TEXT_TAG_NAMES = ["SCRIPT", "STYLE", "TEXTAREA", "TITLE", "XMP", "IFRAME", "NOEMBED", "NOFRAMES", "PLAINTEXT", "NOSCRIPT"];
const COMMENT_NODE_FILTER = 128;
// Kept from the options a user script receives: the live objects, the progress callback, the
// frames, the extension's task and a setting of its own.
const USER_SCRIPT_OMITTED_OPTION_NAMES: readonly (keyof CaptureOptions)[] = ["win", "doc", "onprogress", "frames", "taskId", "_migratedTemplateFormat"];
// Kept from them too, and from the options a user script returns: the extension's settings for
// its destinations, which the core knows nothing of, and the credentials.
const PROTECTED_OPTION_NAMES: readonly string[] = [
	"password",
	"woleetKey",
	"saveToGDrive",
	"saveToDropbox",
	"saveWithCompanion",
	"forceWebAuthFlow",
	"saveWithWebDAV",
	"webDAVURL",
	"webDAVUser",
	"webDAVPassword",
	"saveWithMCP",
	"mcpServerUrl",
	"mcpAuthToken",
	"saveToGitHub",
	"githubToken",
	"githubUser",
	"githubRepository",
	"githubBranch",
	"saveToRestFormApi",
	"saveToRestFormApiUrl",
	"saveToRestFormApiToken",
	"saveToRestFormApiFileFieldName",
	"saveToRestFormApiUrlFieldName",
	"saveToS3",
	"S3Domain",
	"S3Region",
	"S3Bucket",
	"S3AccessKey",
	"S3SecretKey"
];
const DEPRECATED_OPTION_NAMES = {
	loadDeferredImages: "loadDeferredContent",
	loadDeferredImagesMaxIdleTime: "loadDeferredContentMaxIdleTime",
	loadDeferredImagesBlockCookies: "loadDeferredContentBlockCookies",
	loadDeferredImagesBlockStorage: "loadDeferredContentBlockStorage",
	loadDeferredImagesKeepZoomLevel: "loadDeferredContentKeepZoomLevel",
	loadDeferredImagesDispatchScrollEvent: "loadDeferredContentDispatchScrollEvent",
	loadDeferredImagesBeforeFrames: "loadDeferredContentBeforeFrames",
	blockAlternativeImages: "removeAlternativeImages"
} as const;
// The options as an older embedder passes them: each deprecated name takes its replacement's type.
type LegacyCaptureOptions = CaptureOptions & { [K in keyof typeof DEPRECATED_OPTION_NAMES]?: CaptureOptions[(typeof DEPRECATED_OPTION_NAMES)[K]] };
const addEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void => globalThis.addEventListener(type, listener, options);
const removeEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void => globalThis.removeEventListener(type, listener, options);
// eslint-disable-next-line no-unused-vars
const dispatchEvent = (event: Event): void => { try { globalThis.dispatchEvent(event); } catch (error) {  /* ignored */ } };
const JSON = globalThis.JSON;
const crypto = globalThis.crypto;
const TextEncoder = globalThis.TextEncoder;
const Blob = globalThis.Blob;
const CustomEvent = globalThis.CustomEvent;
const URL = globalThis.URL;
const DOMParser = globalThis.DOMParser;
const Uint8Array = globalThis.Uint8Array;
const btoa = globalThis.btoa;
const FileReader = globalThis.FileReader;

interface DrawnCharacters {
	characters: string;
	unknown?: boolean;
}

interface UsedFontCharacters {
	fontFamily: string;
	fontStyle: string;
	charCodes: Set<number>;
	unknown: boolean;
}

// What getElementsInfo collects while walking a document and its shadow roots.
interface ElementsInfo {
	usedFonts: Map<string, UsedFont>;
	usedFontsCharacters: Map<string, UsedFontCharacters>;
	canvases: CanvasInfo[];
	images: ImageInfo[];
	posters: string[];
	videos: VideoInfo[];
	shadowRoots: ShadowRootInfo[];
	markedElements: Element[];
	invokedIds?: Set<string>;
}

// A stylesheet with its original key and position, retained during cascade ordering.
// The content of a selection: the elements a selector names, with their ancestors and descendants,
// or, without elements, those marked as selected.
interface SelectedContent {
	elements?: Set<Element>;
}

interface StylesheetEntry {
	stylesheetInfo: StylesheetInfo;
	key: StylesheetKey | number;
	index: number;
}

export type { LegacyCaptureOptions, NestingOptions };
export {
	initUserScriptHandler,
	getElementCharacters,
	getPseudoElementCharacters,
	getMarkerCharacters,
	normalizeSerializedCSSText,
	initDoc,
	preProcessDoc,
	testInvokedElement,
	postProcessDoc,
	serialize,
	removeQuotes,
	flatten,
	getFontWeight,
	getFontStretch,
	getStylesheetsInCascadeOrder,
	isCSSStyleElement,
	normalizeFontFamily,
	getShadowRoot,
	appendInfobar,
	getContentSize,
	getDataURI,
	digest,
	getValidFilename,
	DEFAULT_REPLACED_CHARACTERS,
	DEFAULT_REPLACEMENT_CHARACTER,
	DEFAULT_REPLACEMENT_CHARACTERS,
	parseDocContent,
	markInvalidNesting,
	fixInvalidNesting,
	removeNestingMarkers,
	getNestingMarkerData,
	normalizeOptions,
	ON_BEFORE_CAPTURE_EVENT_NAME,
	ON_AFTER_CAPTURE_EVENT_NAME,
	WIN_ID_ATTRIBUTE_NAME,
	PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME,
	REMOVED_CONTENT_ATTRIBUTE_NAME,
	CUSTOM_STYLESHEET_ATTRIBUTE_NAME,
	DARK_READER_STYLESHEET_MARKER,
	HIDDEN_CONTENT_ATTRIBUTE_NAME,
	HIDDEN_FRAME_ATTRIBUTE_NAME,
	IMAGE_ATTRIBUTE_NAME,
	POSTER_ATTRIBUTE_NAME,
	VIDEO_ATTRIBUTE_NAME,
	CANVAS_ATTRIBUTE_NAME,
	INPUT_VALUE_ATTRIBUTE_NAME,
	INPUT_CHECKED_ATTRIBUTE_NAME,
	SHADOW_ROOT_ATTRIBUTE_NAME,
	SLOT_ATTRIBUTE_NAME,
	ASSIGNED_SLOT_ATTRIBUTE_NAME,
	ASSIGNED_SLOT_SEPARATOR,
	STYLE_ATTRIBUTE_NAME,
	LAZY_SRC_ATTRIBUTE_NAME,
	STYLESHEET_ATTRIBUTE_NAME,
	LINK_STYLESHEET_ATTRIBUTE_NAME,
	DISABLED_STYLESHEET_ATTRIBUTE_NAME,
	APPLIED_STYLESHEET_ATTRIBUTE_NAME,
	SELECTED_CONTENT_ATTRIBUTE_NAME,
	SELECTED_TEXT_ATTRIBUTE_NAME,
	INVALID_ELEMENT_ATTRIBUTE_NAME,
	ASYNC_SCRIPT_ATTRIBUTE_NAME,
	COMMENT_HEADER,
	COMMENT_HEADER_LEGACY,
	SINGLE_FILE_UI_ELEMENT_CLASS,
	EMPTY_RESOURCE,
	INFOBAR_TAGNAME,
	WAIT_FOR_USERSCRIPT_PROPERTY_NAME,
	MESSAGE_PREFIX,
	NO_SCRIPT_PROPERTY_NAME,
	NESTING_TRACK_ID_ATTRIBUTE_NAME,
	NESTING_START_MARKER,
	NESTING_END_MARKER,
	NESTING_RECREATED_ATTRIBUTE_NAME,
	getPosterDataURI
};

function normalizeOptions(options: LegacyCaptureOptions): CaptureOptions {
	let normalizedOptions = options;
	if (options) {
		Object.keys(DEPRECATED_OPTION_NAMES).forEach(deprecatedName => {
			const optionName = DEPRECATED_OPTION_NAMES[deprecatedName];
			if (options[deprecatedName] !== undefined && options[optionName] === undefined) {
				if (normalizedOptions == options) {
					normalizedOptions = Object.assign({}, options);
				}
				normalizedOptions[optionName] = options[deprecatedName];
			}
		});
	}
	return normalizedOptions;
}

function getPosterDataURI(canvasElement: HTMLCanvasElement): string {
	if (canvasElement.width && canvasElement.height) {
		for (const contentType of POSTER_CONTENT_TYPES) {
			const dataURI = canvasElement.toDataURL(contentType, POSTER_QUALITY);
			if (dataURI.startsWith("data:" + contentType)) {
				return dataURI;
			}
		}
		const dataURI = canvasElement.toDataURL("image/png");
		if (dataURI != EMPTY_RESOURCE) {
			return dataURI;
		}
	}
}

function initUserScriptHandler(): void {
	addEventListener(ON_INIT_USERSCRIPT_EVENT, onInitUserScript);
}

function onInitUserScript({ detail }: CustomEvent): void {
	globalThis[WAIT_FOR_USERSCRIPT_PROPERTY_NAME] = async (eventPrefixName: string, options: CaptureOptions) => {
		const userScriptOptions = Object.assign({}, options);
		USER_SCRIPT_OMITTED_OPTION_NAMES.forEach(name => delete userScriptOptions[name]);
		PROTECTED_OPTION_NAMES.forEach(name => delete userScriptOptions[name]);
		let detailUserScript;
		try {
			detailUserScript = detail == "jsonDetail" ? JSON.stringify({ options: userScriptOptions }) : { options: userScriptOptions };
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		const event = new CustomEvent(eventPrefixName + "-request", { cancelable: true, detail: detailUserScript });
		const responseEventName = eventPrefixName + "-response";
		let resolvePromiseResponse;
		const promiseResponse = new Promise(resolve => (resolvePromiseResponse = resolve));
		const onResponse = event => {
			if (event.detail) {
				try {
					const detail = typeof event.detail == "string" ? JSON.parse(event.detail) : event.detail;
					if (detail.options) {
						PROTECTED_OPTION_NAMES.forEach(name => delete detail.options[name]);
						Object.assign(options, detail.options);
					}
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
			resolvePromiseResponse();
		};
		addEventListener(responseEventName, onResponse);
		dispatchEvent(event);
		if (event.defaultPrevented) {
			await promiseResponse;
		}
		removeEventListener(responseEventName, onResponse);
	};
}

function initDoc(doc: Document): void {
	doc.querySelectorAll("meta[http-equiv=refresh]").forEach(element => {
		element.removeAttribute("http-equiv");
		element.setAttribute("disabled-http-equiv", "refresh");
	});
}

// the stylesheets of Dark Reader in the document and in its shadow roots: those of its style
// elements, and the adopted ones, which it opens with a rule naming it
function getDarkReaderStyleSheets(doc: Document): CSSStyleSheet[] {
	const sheets: CSSStyleSheet[] = [];
	[doc, ...getShadowRoots(doc.documentElement)].forEach((root: Document | ShadowRoot) => {
		root.querySelectorAll<HTMLStyleElement>("style.darkreader").forEach(styleElement => {
			if (styleElement.sheet) {
				sheets.push(styleElement.sheet);
			}
		});
		Array.from(root.adoptedStyleSheets || []).forEach(sheet => {
			const firstRule = sheet.cssRules[0] as CSSStyleRule;
			if (firstRule && firstRule.selectorText && firstRule.selectorText.startsWith(DARK_READER_STYLESHEET_MARKER)) {
				sheets.push(sheet);
			}
		});
	});
	return sheets;
}

// preProcessDocAsDisplayed with the stylesheets of Dark Reader off meanwhile when its theme is to
// be left out of the saved page, so that the page is measured as it is without the theme: which
// elements are hidden, which fonts are used, what color is behind a canvas. They are on again
// before this returns, within the same task, so the page is never painted without them
function preProcessDoc(doc: Document, win: Window & typeof globalThis, options: CaptureOptions): DocData {
	const sheets = options.removeDarkReader && doc.documentElement ? getDarkReaderStyleSheets(doc).filter(sheet => !sheet.disabled) : [];
	sheets.forEach(sheet => sheet.disabled = true);
	try {
		return preProcessDocAsDisplayed(doc, win, options);
	} finally {
		sheets.forEach(sheet => sheet.disabled = false);
	}
}

function preProcessDocAsDisplayed(doc: Document, win: Window & typeof globalThis, options: CaptureOptions): DocData {
	doc.querySelectorAll("noscript:not([" + DISABLED_NOSCRIPT_ATTRIBUTE_NAME + "])").forEach(element => {
		element.setAttribute(DISABLED_NOSCRIPT_ATTRIBUTE_NAME, element.textContent);
		element.textContent = "";
	});
	initDoc(doc);
	if (options.customStylesheet) {
		insertCustomStylesheet(doc, options.customStylesheet);
	}
	if (doc.head) {
		doc.head.querySelectorAll(FLOW_ELEMENTS_SELECTOR).forEach((element: HTMLElement) => element.hidden = true);
	}
	doc.querySelectorAll("svg foreignObject").forEach(element => {
		const flowElements = element.querySelectorAll("html > head > " + FLOW_ELEMENTS_SELECTOR + ", html > body > " + FLOW_ELEMENTS_SELECTOR);
		if (flowElements.length) {
			Array.from(element.childNodes).forEach(node => node.remove());
			flowElements.forEach(flowElement => element.appendChild(flowElement));
		}
	});
	const invalidElements = new Map<Element, Element>();
	let elementsInfo: ElementsInfo;
	if (win && doc.documentElement) {
		markInvalidNesting(doc);
		try {
			doc.dispatchEvent(new CustomEvent(CLEAR_ADOPTED_STYLESHEETS_CACHE_EVENT));
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		elementsInfo = getElementsInfo(win, doc, doc.documentElement, options, undefined, undefined, undefined, getSelectedContent(doc, options));
		markDisabledStylesheets(doc, elementsInfo.markedElements);
		if ((options.removeUnusedFonts || options.removeUnusedGlyphs) && doc.defaultView) {
			getRootElementUsedFonts(win, doc.documentElement, elementsInfo);
		}
		if (options.moveStylesInHead) {
			doc.querySelectorAll("body style, body ~ style").forEach(element => {
				const computedStyle = getComputedStyle(win, element);
				if (computedStyle && testHiddenElement(element, computedStyle)) {
					element.setAttribute(STYLE_ATTRIBUTE_NAME, "");
					elementsInfo.markedElements.push(element);
				}
			});
		}
	} else {
		elementsInfo = {
			canvases: [],
			images: [],
			posters: [],
			videos: [],
			usedFonts: new Map(),
			usedFontsCharacters: new Map(),
			shadowRoots: [],
			markedElements: []
		};
	}
	setNestingMarkersData(doc);
	const linkStylesheets = markLinkStylesheets(doc, elementsInfo.markedElements);
	let referrer = "";
	if (doc.referrer) {
		try {
			referrer = new URL("/", new URL(doc.referrer).origin).href;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
	return {
		canvases: elementsInfo.canvases,
		fonts: getFontsData(doc),
		worklets: getWorkletsData(doc),
		stylesheets: getStylesheetsData(doc, elementsInfo.markedElements),
		linkStylesheets,
		images: elementsInfo.images,
		posters: elementsInfo.posters,
		videos: elementsInfo.videos,
		usedFonts: Array.from(elementsInfo.usedFonts.values()),
		usedFontsCharacters: serializeUsedFontsCharacters(elementsInfo.usedFontsCharacters),
		shadowRoots: elementsInfo.shadowRoots,
		referrer,
		markedElements: elementsInfo.markedElements,
		invalidElements,
		scrollPosition: { x: win.scrollX, y: win.scrollY },
		adoptedStyleSheets: getStylesheetsContent(doc.adoptedStyleSheets),
		manifestData: options.manifest ? getManifestData(doc, win) : undefined
	};
}

function getManifestData(doc: Document, win: Window): ManifestData {
	const manifestData: ManifestData = { url: doc.documentURI, timings: {} };
	try {
		const lastModified = new Date(doc.lastModified);
		if (!isNaN(lastModified.getTime())) {
			manifestData.lastModified = lastModified.toISOString();
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	try {
		const performance = win.performance;
		manifestData.timeOrigin = new Date(performance.timeOrigin).toISOString();
		const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
		if (navigation) {
			manifestData.navigation = { ...getTimingData(navigation), type: navigation.type, redirectCount: navigation.redirectCount };
		}
		performance.getEntriesByType("resource").forEach((entry: PerformanceResourceTiming) => manifestData.timings[entry.name] = getTimingData(entry));
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	try {
		manifestData.environment = {
			userAgent: win.navigator.userAgent,
			viewport: { width: win.innerWidth, height: win.innerHeight, devicePixelRatio: win.devicePixelRatio },
			media: {
				prefersColorScheme: win.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
				prefersReducedMotion: win.matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduce" : "no-preference"
			}
		};
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	return manifestData;
}

function getTimingData(entry: PerformanceResourceTiming): ManifestTiming {
	const timingData: ManifestTiming = {
		transferSize: entry.transferSize,
		encodedBodySize: entry.encodedBodySize,
		decodedBodySize: entry.decodedBodySize,
		nextHopProtocol: entry.nextHopProtocol
	};
	if (entry.responseStatus) {
		timingData.status = entry.responseStatus;
	}
	return timingData;
}

function insertCustomStylesheet(doc: Document, content: string): void {
	const parentElement = doc.body || doc.documentElement;
	if (parentElement) {
		const styleElement = doc.createElement("style");
		styleElement.setAttribute(CUSTOM_STYLESHEET_ATTRIBUTE_NAME, "");
		styleElement.textContent = content;
		parentElement.appendChild(styleElement);
	}
}

function markInvalidNesting(doc: Document): void {
	if (!doc.body) {
		return;
	}
	removeNestingMarkers(doc);
	markInvalidNestingInRoot(doc, doc.body, "", () => serialize(doc));
	getShadowRoots(doc.body).forEach((shadowRoot, indexShadowRoot) =>
		markInvalidNestingInRoot(doc, shadowRoot, NESTING_SHADOW_ROOT_TRACK_ID_PREFIX + indexShadowRoot, () => shadowRoot.innerHTML));
}

function markInvalidNestingInRoot(doc: Document, root: Element | ShadowRoot, rootTrackId: string, getContent: () => string): void {
	if (rootTrackId) {
		Array.from(root.children).forEach((child, indexChild) => addTrackIds(child, indexChild, rootTrackId));
	} else {
		addTrackIds(root as Element);
	}
	const verificationDoc = parseDocContent(getContent());
	const markedMap = buildTrackIdMap(root);
	const normalizedMap = buildTrackIdMap(verificationDoc.documentElement);
	const trackIds: Set<string> = new Set();
	const droppedElements = [];
	Object.keys(markedMap).forEach(id => {
		if (id in normalizedMap) {
			const markedParent = markedMap[id].parentElement?.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME) || null;
			const normalizedParent = normalizedMap[id]?.parentElement?.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME) || null;
			if (markedParent !== normalizedParent) {
				let current = markedMap[id];
				while (current && current !== root) {
					const currentId = current.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
					if (currentId) {
						trackIds.add(currentId);
					}
					current = current.parentElement;
				}
			}
		} else if (testDroppedElement(markedMap[id])) {
			trackIds.add(id);
			droppedElements.push(markedMap[id]);
		}
	});
	droppedElements.forEach(element => {
		const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
		element.prepend(doc.createComment(NESTING_START_MARKER + id));
		element.append(doc.createComment(NESTING_END_MARKER + id));
	});
	setNestingMarkersData(root);
	if (rootTrackId) {
		Array.from(root.children).forEach(child => cleanupTrackIds(child, trackIds));
	} else {
		cleanupTrackIds(root as Element, trackIds);
	}

	function addTrackIds(element: Element, index: number = 0, parentTrackId: string = ""): void {
		const trackId = parentTrackId ? `${parentTrackId}.${index + 1}` : `${index + 1}`;
		const tagName = element.tagName.toUpperCase();
		if (!(parentTrackId && (tagName == "BODY" || tagName == "HEAD" || tagName == "HTML"))) {
			element.setAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME, trackId);
		}
		Array.from(element.children).forEach((child, indexChild) => addTrackIds(child, indexChild, trackId));
	}

	function buildTrackIdMap(root: Element | ShadowRoot): Record<string, Element> {
		const trackIds = {};
		if ((root as Element).getAttribute) {
			traverse(root as Element);
		} else {
			Array.from(root.children).forEach(traverse);
		}
		return trackIds;

		function traverse(element: Element): void {
			if (element.getAttribute) {
				const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
				if (id) {
					trackIds[id] = element;
				}
				Array.from(element.children).forEach(traverse);
			}
		}
	}

	function testDroppedElement(element: Element): boolean {
		if (element.namespaceURI != HTML_NAMESPACE) {
			return false;
		}
		let ancestor = element.parentElement;
		while (ancestor) {
			const tagName = ancestor.tagName.toUpperCase();
			if (tagName == "TEMPLATE" || RAW_TEXT_TAG_NAMES.includes(tagName)) {
				return false;
			}
			ancestor = ancestor.parentElement;
		}
		return true;
	}

	function cleanupTrackIds(element: Element, toKeep: Set<string>): void {
		const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
		if (id && !toKeep.has(id)) {
			element.removeAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
		}
		Array.from(element.children).forEach(child => cleanupTrackIds(child, toKeep));
	}
}

function getShadowRoots(element: Element | ShadowRoot, shadowRoots: ShadowRoot[] = []): ShadowRoot[] {
	Array.from(element.children).forEach(child => {
		if (child.namespaceURI == HTML_NAMESPACE && !child.classList.contains(SINGLE_FILE_UI_ELEMENT_CLASS) && child.tagName.toLowerCase() != INFOBAR_TAGNAME) {
			const shadowRoot = getShadowRoot(child);
			if (shadowRoot) {
				shadowRoots.push(shadowRoot);
				getShadowRoots(shadowRoot, shadowRoots);
			}
		}
		getShadowRoots(child, shadowRoots);
	});
	return shadowRoots;
}

function getNestingMarkerData(element: Element): string {
	return encodeURIComponent(JSON.stringify({
		tag: element.localName,
		attributes: Array.from(element.attributes)
			.filter(attribute => attribute.name != NESTING_RECREATED_ATTRIBUTE_NAME)
			.map(attribute => [attribute.name, attribute.value])
	}));
}

function setNestingMarkersData(root: Document | Element | ShadowRoot): void {
	const walker = (root.ownerDocument || (root as Document)).createTreeWalker(root, COMMENT_NODE_FILTER);
	while (walker.nextNode()) {
		const comment = walker.currentNode as Comment;
		if (comment.data.startsWith(NESTING_START_MARKER)) {
			const id = comment.data.substring(NESTING_START_MARKER.length).split(" ")[0];
			comment.data = NESTING_START_MARKER + id + " " + getNestingMarkerData(comment.parentNode as Element);
		}
	}
}

function removeNestingMarkers(doc: Document): void {
	if (doc.body) {
		[doc, ...getShadowRoots(doc.body)].forEach(root => {
			const comments = [];
			const walker = doc.createTreeWalker(root, COMMENT_NODE_FILTER);
			while (walker.nextNode()) {
				if ((walker.currentNode as Comment).data.startsWith(NESTING_START_MARKER) || (walker.currentNode as Comment).data.startsWith(NESTING_END_MARKER)) {
					comments.push(walker.currentNode);
				}
			}
			comments.forEach(comment => comment.remove());
		});
	}
}

// Where fixInvalidNesting works and how far: one root rather than the body and its templates;
// only recreating the misnested elements; merging the copies a split produced.
interface NestingOptions {
	rootElement?: Element;
	recreateOnly?: boolean;
	mergeCopies?: boolean;
}

// written into saved pages, so its types have to be ones strip-types.js removes without a trace: no
// casts, which need parentheses
function fixInvalidNesting(document, NESTING_TRACK_ID_ATTRIBUTE_NAME, preventCleanup = false, options: NestingOptions = {}) {
	const START_MARKER = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-start ";
	const END_MARKER = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-end ";
	const RECREATED_ATTRIBUTE_NAME = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-recreated";
	if (document.currentScript) {
		document.currentScript.remove();
	}
	const roots = [];
	if (options.rootElement) {
		roots.push(options.rootElement);
	} else if (document.body) {
		addRoots(document.body);
	}
	roots.forEach(root => {
		recreateElements(root);
		if (!options.recreateOnly) {
			moveElements(root);
		}
	});
	if (!preventCleanup) {
		roots.forEach(root => {
			const elements: Element[] = Array.from(root.querySelectorAll("[" + NESTING_TRACK_ID_ATTRIBUTE_NAME + "]"));
			if (root.getAttribute && root.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME)) {
				elements.push(root);
			}
			elements.forEach(element => element.removeAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME));
		});
	}

	function addRoots(root) {
		roots.push(root);
		root.querySelectorAll("*").forEach(element => {
			if (element.shadowRoot) {
				addRoots(element.shadowRoot);
			}
		});
	}

	function recreateElements(root) {
		const startComments = [];
		const walker = document.createTreeWalker(root, 128);
		while (walker.nextNode()) {
			if (walker.currentNode.data.startsWith(START_MARKER)) {
				startComments.push(walker.currentNode);
			}
		}
		startComments.forEach(startComment => {
			const separatorIndex = startComment.data.indexOf(" ", START_MARKER.length);
			let endComment, data;
			if (separatorIndex != -1) {
				const id = startComment.data.substring(START_MARKER.length, separatorIndex);
				endComment = startComment.nextSibling;
				while (endComment && !(endComment.nodeType == 8 && endComment.data == END_MARKER + id)) {
					endComment = endComment.nextSibling;
				}
				try {
					data = globalThis.JSON.parse(decodeURIComponent(startComment.data.substring(separatorIndex + 1)));
				} catch {
					/* ignored */
				}
			}
			if (endComment && data) {
				const element = document.createElement(data.tag);
				data.attributes.forEach(([name, value]) => {
					try {
						element.setAttribute(name, value);
					} catch {
						/* ignored */
					}
				});
				if (preventCleanup) {
					element.setAttribute(RECREATED_ATTRIBUTE_NAME, "");
				}
				startComment.before(element);
				while (startComment.nextSibling != endComment) {
					element.appendChild(startComment.nextSibling);
				}
				startComment.remove();
				endComment.remove();
			}
		});
	}

	function moveElements(root) {
		const trackIds = {};
		const elements = [];
		if (root.getAttribute) {
			buildTrackIdMap(root);
		} else {
			Array.from(root.children).forEach(buildTrackIdMap);
		}
		elements.forEach(element => {
			const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
			const originalElement = trackIds[id];
			if (originalElement != element) {
				if (!preventCleanup || options.mergeCopies) {
					if (originalElement.contains(element)) {
						element.replaceWith(...element.childNodes);
					} else {
						originalElement.append(...element.childNodes);
						element.remove();
					}
				}
			} else {
				const idParts = id.split(".");
				if (idParts.length > 1) {
					const parentId = idParts.slice(0, -1).join(".");
					const expectedParent = trackIds[parentId];
					if (expectedParent && element.parentElement !== expectedParent && !element.contains(expectedParent)) {
						const followingNodes = [];
						let sibling = element.nextSibling;
						while (sibling && sibling.nodeType != 1) {
							followingNodes.push(sibling);
							sibling = sibling.nextSibling;
						}
						expectedParent.appendChild(element);
						if (sibling && trackIds[sibling.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME)] === sibling && getParentTrackId(sibling) == parentId) {
							expectedParent.append(...followingNodes);
						}
					}
				}
			}
		});

		function getParentTrackId(element) {
			return element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME).split(".").slice(0, -1).join(".");
		}

		function buildTrackIdMap(element) {
			const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
			if (id) {
				if (!(id in trackIds)) {
					trackIds[id] = element;
				}
				elements.push(element);
			}
			Array.from(element.children).forEach(buildTrackIdMap);
		}
	}
}

// oxlint-disable-next-line oxc/only-used-in-recursion -- adoptedStyleSheetsCache is only passed down
function getElementsInfo(win: Window & typeof globalThis, doc: Document, element: Element | ShadowRoot, options: CaptureOptions, data: ElementsInfo = { usedFonts: new Map(), usedFontsCharacters: new Map(), canvases: [], images: [], posters: [], videos: [], shadowRoots: [], markedElements: [] }, adoptedStyleSheetsCache: Map<CSSStyleSheet, string> = new Map(), ascendantHidden?: boolean, selectedContent?: SelectedContent): ElementsInfo {
	if (element.childNodes) {
		const elements = Array.from(element.childNodes).filter(node => (node instanceof win.HTMLElement) || (node instanceof win.SVGElement) || (node instanceof globalThis.HTMLElement) || (node instanceof globalThis.SVGElement));
		elements.forEach((element: Element) => {
			let elementHidden, elementKept, computedStyle, headChild;
			if (!options.autoSaveExternalSave && (options.removeHiddenElements || options.removeUnusedFonts || options.removeUnusedGlyphs || options.compressHTML)) {
				computedStyle = getComputedStyle(win, element);
				if (options.removeHiddenElements || options.removeUnusedFonts || options.removeUnusedGlyphs) {
					headChild = Boolean(element.closest("html > head"));
				}
				if ((element instanceof win.HTMLElement) || (element instanceof globalThis.HTMLElement)) {
					if (options.removeHiddenElements) {
						elementKept = ((ascendantHidden || headChild) && KEPT_TAG_NAMES.includes(element.tagName.toUpperCase())) || element.closest("details") || testInvokedElement(element, doc, data);
						if (!elementKept) {
							elementHidden = ascendantHidden || testHiddenElement(element, computedStyle);
							if (elementHidden && !IGNORED_TAG_NAMES.includes(element.tagName.toUpperCase())) {
								element.setAttribute(HIDDEN_CONTENT_ATTRIBUTE_NAME, "");
								data.markedElements.push(element);
							}
						}
					}
				}
				if (!elementHidden) {
					if (options.compressHTML && computedStyle) {
						const whiteSpace = computedStyle.getPropertyValue("white-space");
						if (whiteSpace && whiteSpace.startsWith("pre")) {
							element.setAttribute(PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME, "");
							data.markedElements.push(element);
						}
					}
					if ((options.removeUnusedFonts || options.removeUnusedGlyphs) && doc.defaultView && !headChild && testSelectedContent(element, selectedContent)) {
						const elementCharacters = getElementCharacters(win, element, computedStyle);
						getUsedFont(computedStyle, data.usedFonts, data.usedFontsCharacters, elementCharacters);
						const beforeStyle = getComputedStyle(win, element, ":before");
						getUsedFont(beforeStyle, data.usedFonts, data.usedFontsCharacters, getPseudoElementCharacters(beforeStyle, element));
						const afterStyle = getComputedStyle(win, element, ":after");
						getUsedFont(afterStyle, data.usedFonts, data.usedFontsCharacters, getPseudoElementCharacters(afterStyle, element));
						const display = computedStyle ? computedStyle.getPropertyValue("display") : "";
						const tagName = element.tagName.toUpperCase();
						if (display == "list-item") {
							const markerStyle = getComputedStyle(win, element, "::marker");
							getUsedFont(markerStyle, data.usedFonts, data.usedFontsCharacters, getMarkerCharacters(markerStyle, computedStyle, element));
						}
						if (BLOCK_CONTAINER_DISPLAY_VALUES.includes(display)) {
							getUsedFont(getComputedStyle(win, element, ":first-letter"), data.usedFonts, data.usedFontsCharacters, elementCharacters);
							getUsedFont(getComputedStyle(win, element, "::first-line"), data.usedFonts, data.usedFontsCharacters, elementCharacters);
						}
						if ((tagName == "INPUT" || tagName == "TEXTAREA") && element.getAttribute("placeholder")) {
							getUsedFont(getComputedStyle(win, element, "::placeholder"), data.usedFonts, data.usedFontsCharacters, { characters: element.getAttribute("placeholder") });
						}
						if (tagName == "INPUT" && (element as HTMLInputElement).type == "file") {
							getUsedFont(getComputedStyle(win, element, "::file-selector-button"), data.usedFonts);
						}
					}
				}
			}
			getResourcesInfo(win, doc, element, options, data, elementHidden, computedStyle);
			const shadowRoot = !((element instanceof win.SVGElement) || (element instanceof globalThis.SVGElement)) && getShadowRoot(element);
			if (shadowRoot && !element.classList.contains(SINGLE_FILE_UI_ELEMENT_CLASS) && element.tagName.toLowerCase() != INFOBAR_TAGNAME) {
				const shadowRootInfo: ShadowRootInfo = {};
				element.setAttribute(SHADOW_ROOT_ATTRIBUTE_NAME, String(data.shadowRoots.length));
				data.markedElements.push(element);
				data.shadowRoots.push(shadowRootInfo);
				try {
					if (shadowRoot.adoptedStyleSheets) {

						const listener = event => shadowRootInfo.adoptedStyleSheets = event.detail.adoptedStyleSheets;
						shadowRoot.addEventListener(GET_ADOPTED_STYLESHEETS_RESPONSE_EVENT, listener);
						shadowRoot.dispatchEvent(new CustomEvent(GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, { bubbles: true }));
						if (!shadowRootInfo.adoptedStyleSheets) {
							element.dispatchEvent(new CustomEvent(GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, { bubbles: true }));
						}
						shadowRoot.removeEventListener(GET_ADOPTED_STYLESHEETS_RESPONSE_EVENT, listener);

					}
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
				getElementsInfo(win, doc, shadowRoot, options, data, adoptedStyleSheetsCache, elementHidden);
				markDisabledStylesheets(shadowRoot, data.markedElements);
				setNestingMarkersData(shadowRoot);
				if (shadowRoot.slotAssignment == "manual") {
					shadowRootInfo.slotAssignment = shadowRoot.slotAssignment;
					shadowRoot.querySelectorAll("slot").forEach((slotElement, indexSlot) => {
						slotElement.setAttribute(SLOT_ATTRIBUTE_NAME, String(indexSlot));
						data.markedElements.push(slotElement);
						slotElement.assignedNodes().filter(node => node.nodeType == ELEMENT_NODE_TYPE).forEach((node: Element, indexNode) => {
							node.setAttribute(ASSIGNED_SLOT_ATTRIBUTE_NAME, indexSlot + ASSIGNED_SLOT_SEPARATOR + indexNode);
							data.markedElements.push(node);
						});
					});
				}
				shadowRootInfo.content = shadowRoot.innerHTML;
				shadowRootInfo.mode = shadowRoot.mode;
				shadowRootInfo.delegatesFocus = shadowRoot.delegatesFocus;
				shadowRootInfo.clonable = shadowRoot.clonable;
				shadowRootInfo.serializable = shadowRoot.serializable;
				try {
					if (shadowRoot.adoptedStyleSheets) {
						shadowRoot.dispatchEvent(new CustomEvent(UNREGISTER_GET_ADOPTED_STYLESHEETS_REQUEST_EVENT, { bubbles: true }));
					}
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
			getElementsInfo(win, doc, element, options, data, adoptedStyleSheetsCache, elementHidden, selectedContent);
			if (!options.autoSaveExternalSave && options.removeHiddenElements && ascendantHidden) {
				if (elementKept || element.getAttribute(KEPT_CONTENT_ATTRIBUTE_NAME) == "") {
					if (element.parentElement) {
						element.parentElement.setAttribute(KEPT_CONTENT_ATTRIBUTE_NAME, "");
						data.markedElements.push(element.parentElement);
					}
				} else if (elementHidden) {
					element.setAttribute(REMOVED_CONTENT_ATTRIBUTE_NAME, "");
					data.markedElements.push(element);
				}
			}
		});
	}
	return data;
}

function getStylesheetsContent(styleSheets: CSSStyleSheet[], adoptedStyleSheetsCache: Map<CSSStyleSheet, string> = new Map()): string[] {
	if (styleSheets) {
		const result = [];
		for (const styleSheet of Array.from(styleSheets).filter(sheet => !sheet.disabled)) {
			if (adoptedStyleSheetsCache.has(styleSheet)) {
				result.push(adoptedStyleSheetsCache.get(styleSheet));
			} else {
				let cssText = "";
				if (styleSheet && styleSheet.cssRules) {
					for (const cssRule of styleSheet.cssRules) {
						cssText += getSerializedCSSText(cssRule) + "\n";
					}
				}
				adoptedStyleSheetsCache.set(styleSheet, cssText);
				result.push(cssText);
			}
		}
		return result;
	} else {
		return [];
	}
}

function isBlankCanvas(doc: Document, element: HTMLCanvasElement, dataURI: string): boolean {
	const blankElement = doc.createElement("canvas");
	blankElement.width = element.width;
	blankElement.height = element.height;
	return blankElement.toDataURL("image/png") == dataURI;
}

function getResourcesInfo(win: Window, doc: Document, element: Element, options: CaptureOptions, data: ElementsInfo, elementHidden: boolean, computedStyle: CSSStyleDeclaration): void {
	const tagName = element.tagName && element.tagName.toUpperCase();
	if (tagName == "CANVAS") {
		const canvasElement = element as HTMLCanvasElement;
		const canvasComputedStyle = computedStyle || getComputedStyle(win, canvasElement);
		const canvasData: CanvasInfo = {
			backgroundColor: canvasComputedStyle && canvasComputedStyle.getPropertyValue("background-color")
		};
		try {
			const dataURI = canvasElement.toDataURL("image/png");
			const backgroundImage = canvasComputedStyle ? canvasComputedStyle.getPropertyValue("background-image") : canvasElement.style.getPropertyValue("background-image");
			if (backgroundImage && backgroundImage != "none" && isBlankCanvas(doc, canvasElement, dataURI)) {
				canvasData.blank = true;
			} else {
				canvasData.dataURI = dataURI;
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		data.canvases.push(canvasData);
		canvasElement.setAttribute(CANVAS_ATTRIBUTE_NAME, String(data.canvases.length - 1));
		data.markedElements.push(canvasElement);
	}
	if (tagName == "IMG") {
		const imageElement = element as HTMLImageElement;
		const imageData: ImageInfo = {
			currentSrc: elementHidden ?
				EMPTY_RESOURCE :
				(options.loadDeferredContent && imageElement.getAttribute(LAZY_SRC_ATTRIBUTE_NAME)) || imageElement.currentSrc
		};
		if (!elementHidden && options.removeAlternativeImages) {
			imageData.kept = getKeptImage(win, imageElement, imageData.currentSrc);
		}
		if (!elementHidden && imageElement.complete && imageElement.currentSrc && imageElement.currentSrc != EMPTY_RESOURCE && !imageElement.naturalWidth && !imageElement.naturalHeight) {
			imageData.broken = true;
		}
		if (!elementHidden && imageElement.complete && imageElement.naturalWidth && imageElement.naturalHeight) {
			imageData.naturalSize = { width: imageElement.naturalWidth, height: imageElement.naturalHeight };
		}
		data.images.push(imageData);
		imageElement.setAttribute(IMAGE_ATTRIBUTE_NAME, String(data.images.length - 1));
		data.markedElements.push(imageElement);
		imageElement.removeAttribute(LAZY_SRC_ATTRIBUTE_NAME);
		computedStyle = computedStyle || getComputedStyle(win, imageElement);
		if (computedStyle && imageElement.complete) {
			imageData.size = getSize(win, imageElement, computedStyle);
		}
	}
	if (tagName == "VIDEO") {
		const videoElement = element as HTMLVideoElement;
		const src = videoElement.currentSrc;
		if (src && !src.startsWith("blob:") && !src.startsWith("data:")) {
			const computedStyle = getComputedStyle(win, videoElement);
			const blockLevel = Boolean(computedStyle) && BLOCK_LEVEL_DISPLAY_VALUES.includes(computedStyle.getPropertyValue("display"));
			data.videos.push({
				blockLevel,
				// measured in the live page, which only a blocked video needs
				linkOffset: options.blockVideos ? getVideoLinkOffset(doc, videoElement, blockLevel) : undefined,
				src,
				size: {
					pxWidth: videoElement.clientWidth,
					pxHeight: videoElement.clientHeight,
					videoWidth: videoElement.videoWidth,
					videoHeight: videoElement.videoHeight
				},
				currentTime: videoElement.currentTime
			});
			videoElement.setAttribute(VIDEO_ATTRIBUTE_NAME, String(data.videos.length - 1));
		}
		if (options.blockVideos && !videoElement.getAttribute("poster")) {
			const canvasElement = doc.createElement("canvas");
			const context = canvasElement.getContext("2d");
			canvasElement.width = videoElement.videoWidth;
			canvasElement.height = videoElement.videoHeight;
			try {
				context.drawImage(videoElement, 0, 0, canvasElement.width, canvasElement.height);
				const posterDataURI = getPosterDataURI(canvasElement);
				if (posterDataURI) {
					data.posters.push(posterDataURI);
					videoElement.setAttribute(POSTER_ATTRIBUTE_NAME, String(data.posters.length - 1));
					data.markedElements.push(videoElement);
				}
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		}
	}
	if (tagName == "INPUT") {
		const inputElement = element as HTMLInputElement;
		if (inputElement.type != "password") {
			inputElement.setAttribute(INPUT_VALUE_ATTRIBUTE_NAME, inputElement.value);
			data.markedElements.push(inputElement);
		}
		if (inputElement.type == "radio" || inputElement.type == "checkbox") {
			inputElement.setAttribute(INPUT_CHECKED_ATTRIBUTE_NAME, String(inputElement.checked));
			data.markedElements.push(inputElement);
		}
	}
	if (tagName == "TEXTAREA") {
		element.setAttribute(INPUT_VALUE_ATTRIBUTE_NAME, (element as HTMLTextAreaElement).value);
		data.markedElements.push(element);
	}
	if (tagName == "SELECT") {
		element.querySelectorAll("option").forEach(option => {
			if (option.selected) {
				option.setAttribute(INPUT_VALUE_ATTRIBUTE_NAME, "");
				data.markedElements.push(option);
			}
		});
	}
	if (tagName == "SCRIPT") {
		if ((element as HTMLScriptElement).async && element.getAttribute("async") != "" && element.getAttribute("async") != "async") {
			element.setAttribute(ASYNC_SCRIPT_ATTRIBUTE_NAME, "");
			data.markedElements.push(element);
		}
		element.textContent = element.textContent.replace(/<\/script>/gi, "<\\/script>");
	}
}

function getUsedFont(computedStyle: CSSStyleDeclaration, usedFonts: Map<string, UsedFont>, usedFontsCharacters?: Map<string, UsedFontCharacters>, drawnCharacters?: DrawnCharacters): void {
	if (computedStyle) {
		const fontStyle = computedStyle.getPropertyValue("font-style") || "normal";
		computedStyle.getPropertyValue("font-family").split(",").forEach(fontFamilyName => {
			fontFamilyName = normalizeFontFamily(fontFamilyName);
			if (fontFamilyName) {
				const fontWeight = getFontWeight(computedStyle.getPropertyValue("font-weight"));
				const fontVariant = computedStyle.getPropertyValue("font-variant") || "normal";
				const fontStretch = getFontStretch(computedStyle.getPropertyValue("font-stretch") || "normal");
				const value: UsedFont = [fontFamilyName, fontWeight, fontStyle, fontVariant, fontStretch];
				usedFonts.set(JSON.stringify(value), value);
				if (usedFontsCharacters && drawnCharacters) {
					addUsedFontCharacters(usedFontsCharacters, fontFamilyName, fontStyle, drawnCharacters);
				}
			}
		});
	}
}

function addUsedFontCharacters(usedFontsCharacters: Map<string, UsedFontCharacters>, fontFamilyName: string, fontStyle: string, drawnCharacters: DrawnCharacters): void {
	const key = fontFamilyName + "|" + fontStyle;
	let bucket = usedFontsCharacters.get(key);
	if (!bucket) {
		bucket = { fontFamily: fontFamilyName, fontStyle, charCodes: new Set(), unknown: false };
		usedFontsCharacters.set(key, bucket);
	}
	if (drawnCharacters.unknown) {
		bucket.unknown = true;
	}
	for (const character of drawnCharacters.characters) {
		bucket.charCodes.add(character.codePointAt(0));
	}
}

function getElementCharacters(win: Window & typeof globalThis, element: Element, computedStyle?: CSSStyleDeclaration): DrawnCharacters {
	let characters = "";
	const tagName = element.tagName && element.tagName.toUpperCase();
	if (tagName == "INPUT" || tagName == "TEXTAREA" || tagName == "BUTTON") {
		// a password is drawn as bullets, the characters its font needs, and kept out of the saved page
		const value = (element as HTMLInputElement).type == "password" ? PASSWORD_MASK_CHARACTERS : (element as HTMLInputElement).value || "";
		characters += value + (element.getAttribute("placeholder") || "");
	}
	if (element.childNodes) {
		Array.from(element.childNodes).forEach(node => {
			if (node.nodeType == TEXT_NODE_TYPE) {
				characters += (node as Text).data;
			} else if (node.nodeType == ELEMENT_NODE_TYPE &&
				!((node instanceof win.HTMLElement) || (node instanceof win.SVGElement) ||
					(node instanceof globalThis.HTMLElement) || (node instanceof globalThis.SVGElement))) {
				characters += node.textContent;
			}
		});
	}
	return transformCharacters({ characters }, computedStyle, element);
}

function getMarkerCharacters(markerStyle: CSSStyleDeclaration, computedStyle: CSSStyleDeclaration, element: Element): DrawnCharacters {
	const content = markerStyle && markerStyle.getPropertyValue("content");
	if (content == "none") {
		return { characters: "" };
	}
	if (content && content != "normal") {
		return getPseudoElementCharacters(markerStyle, element);
	}
	const listStyleType = computedStyle ? computedStyle.getPropertyValue("list-style-type").trim() : "";
	if (Object.prototype.hasOwnProperty.call(COUNTER_STYLE_CHARACTERS, listStyleType)) {
		const characters = COUNTER_STYLE_CHARACTERS[listStyleType];
		return transformCharacters({ characters: characters ? characters + COUNTER_FALLBACK_CHARACTERS + MARKER_SUFFIX : "" }, markerStyle || computedStyle, element);
	}
	REGEXP_QUOTED_STRING.lastIndex = 0;
	const match = REGEXP_QUOTED_STRING.exec(listStyleType);
	if (match && match[0] == listStyleType) {
		const characters = match[1] === undefined ? match[2] : match[1];
		return transformCharacters({ characters, unknown: REGEXP_BACKSLASH.test(characters) }, markerStyle || computedStyle, element);
	}
	return { characters: "", unknown: true };
}

function transformCharacters(drawnCharacters: DrawnCharacters, computedStyle: CSSStyleDeclaration, element: Element): DrawnCharacters {
	const textTransform = computedStyle && computedStyle.getPropertyValue("text-transform");
	if (!textTransform || textTransform == "none" || !drawnCharacters.characters) {
		return drawnCharacters;
	}
	const sourceCharacters = drawnCharacters.characters;
	let characters = sourceCharacters, unknown = drawnCharacters.unknown;
	const langElement = element && element.closest && element.closest("[lang]");
	const lang = langElement && langElement.getAttribute("lang");
	textTransform.trim().split(REGEXP_TEXT_TRANSFORM_SEPARATOR).forEach(value => {
		try {
			if (value == "uppercase" || value == "capitalize") {
				characters += sourceCharacters.toUpperCase() + (lang ? sourceCharacters.toLocaleUpperCase(lang) : "");
			} else if (value == "lowercase") {
				characters += sourceCharacters.toLowerCase() + (lang ? sourceCharacters.toLocaleLowerCase(lang) : "");
			} else if (value == "full-width") {
				// after the case keyword in a computed value, and applied to the characters it gave
				characters += getFullWidthCharacters(characters);
			} else {
				unknown = true;
			}
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			unknown = true;
		}
	});
	return { characters, unknown };
}

function getFullWidthCharacters(characters: string): string {
	let result = "";
	for (const character of characters) {
		const codePoint = character.codePointAt(0);
		if (codePoint == 0x20) {
			result += FULL_WIDTH_SPACE;
		} else if (codePoint > 0x20 && codePoint < 0x7F) {
			result += String.fromCodePoint(codePoint + FULL_WIDTH_OFFSET);
		} else {
			result += character;
		}
	}
	return result;
}

function getSelectedContent(doc: Document, options: CaptureOptions): SelectedContent {
	if (doc.body) {
		if (options.selected && doc.body.hasAttribute(SELECTED_CONTENT_ATTRIBUTE_NAME)) {
			return {};
		} else if (options.selectedElementsSelector) {
			let selectedElements: Element[] = [];
			try {
				selectedElements = Array.from(doc.body.querySelectorAll(options.selectedElementsSelector));
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
			if (selectedElements.length) {
				const elements = new Set<Element>();
				selectedElements.forEach(selectedElement => {
					elements.add(selectedElement);
					selectedElement.querySelectorAll("*").forEach(element => elements.add(element));
					let parentElement = selectedElement.parentElement;
					while (parentElement) {
						elements.add(parentElement);
						parentElement = parentElement.parentElement;
					}
				});
				return { elements };
			}
		}
	}
}

function testSelectedContent(element: Element, selectedContent: SelectedContent): boolean {
	return !selectedContent ||
		(selectedContent.elements ? selectedContent.elements.has(element) : element.hasAttribute(SELECTED_CONTENT_ATTRIBUTE_NAME)) ||
		Boolean(element.closest("svg") && element.closest("text, foreignObject"));
}

// getElementsInfo iterates the children of the element it is given, so the root is never visited.
// An inherited property costs nothing there, since every descendant carries the root's value, but a
// pseudo-element on the root has no descendant to speak for it: html::before renders a box with a
// font of its own and nothing else records it. Only a pseudo that generates content is recorded,
// because the computed style of a pseudo that draws nothing still reports the inherited family and
// registering that would mark the whole root font stack as used.
function getRootElementUsedFonts(win: Window, element: Element, data: ElementsInfo): void {
	ROOT_PSEUDO_ELEMENT_NAMES.forEach(pseudoElementName => {
		const computedStyle = getComputedStyle(win, element, pseudoElementName);
		const drawnCharacters = getPseudoElementCharacters(computedStyle, element);
		if (drawnCharacters.characters || drawnCharacters.unknown) {
			getUsedFont(computedStyle, data.usedFonts, data.usedFontsCharacters, drawnCharacters);
		}
	});
}

function getPseudoElementCharacters(computedStyle: CSSStyleDeclaration, element?: Element): DrawnCharacters {
	const content = computedStyle && computedStyle.getPropertyValue("content");
	if (!content || content == "none" || content == "normal") {
		return { characters: "" };
	}
	const visualContent = getVisualContent(content);
	let characters = "";
	REGEXP_QUOTED_STRING.lastIndex = 0;
	let match = REGEXP_QUOTED_STRING.exec(visualContent);
	while (match) {
		characters += match[1] === undefined ? match[2] : match[1];
		match = REGEXP_QUOTED_STRING.exec(visualContent);
	}
	const remainder = visualContent
		.replace(REGEXP_QUOTED_STRING, "")
		.replace(REGEXP_GENERATED_CONTENT_IMAGE, "")
		.trim();
	return transformCharacters({ characters, unknown: Boolean(remainder) || REGEXP_BACKSLASH.test(characters) }, computedStyle, element);
}

function getVisualContent(content: string): string {
	let depth = 0, quote: string;
	for (let index = 0; index < content.length; index++) {
		const character = content.charAt(index);
		if (character == "\\") {
			index++;
		} else if (quote) {
			if (character == quote) {
				quote = null;
			}
		} else if (character == "\"" || character == "'") {
			quote = character;
		} else if (character == "(") {
			depth++;
		} else if (character == ")") {
			depth--;
		} else if (character == "/" && !depth) {
			return content.substring(0, index);
		}
	}
	return content;
}

function serializeUsedFontsCharacters(usedFontsCharacters: Map<string, UsedFontCharacters>): UsedFontCharactersData[] {
	return Array.from(usedFontsCharacters.values()).map(bucket => {
		const ranges: [number, number][] = [];
		Array.from(bucket.charCodes).sort((charCode1, charCode2) => charCode1 - charCode2).forEach(charCode => {
			const lastRange = ranges[ranges.length - 1];
			if (lastRange && charCode == lastRange[1] + 1) {
				lastRange[1] = charCode;
			} else {
				ranges.push([charCode, charCode]);
			}
		});
		return [bucket.fontFamily, bucket.fontStyle, ranges, bucket.unknown ? 1 : 0];
	});
}

function getShadowRoot(element: Element & { openOrClosedShadowRoot?: ShadowRoot }): ShadowRoot {
	const chrome = globalThis.chrome;
	if (element.openOrClosedShadowRoot) {
		return element.openOrClosedShadowRoot;
	} else if (chrome && chrome.dom && chrome.dom.openOrClosedShadowRoot) {
		try {
			return chrome.dom.openOrClosedShadowRoot(element);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			return element.shadowRoot;
		}
	} else {
		return element.shadowRoot;
	}
}

function appendInfobar(doc: Document, options: CaptureOptions, useShadowRoot?: boolean): void {
	return infobar.appendInfobar(doc, options, useShadowRoot);
}

function normalizeFontFamily(fontFamilyName: string = ""): string {
	return removeQuotes(cssUnescape.process(fontFamilyName.trim())).toLowerCase();
}

function testInvokedElement(element: Element, doc: Document, data: Pick<ElementsInfo, "invokedIds">): boolean {
	const invokableElement = element.closest(INVOKABLE_ELEMENTS_SELECTOR);
	if (invokableElement) {
		if (!data.invokedIds) {
			data.invokedIds = new Set();
			doc.querySelectorAll(INVOKERS_SELECTOR).forEach(invoker => INVOKER_ATTRIBUTE_NAMES.forEach(attributeName => {
				if (invoker.hasAttribute(attributeName)) {
					data.invokedIds.add(invoker.getAttribute(attributeName));
				}
			}));
		}
		return data.invokedIds.has(invokableElement.id);
	}
	return false;
}

function testHiddenElement(element: Element, computedStyle: CSSStyleDeclaration): boolean {
	let hidden = false;
	if (computedStyle) {
		const display = computedStyle.getPropertyValue("display");
		const opacity = computedStyle.getPropertyValue("opacity");
		const visibility = computedStyle.getPropertyValue("visibility");
		const position = computedStyle.getPropertyValue("position");
		hidden = display == "none";
		// an invisible element is hidden when its box takes no room and acts on nothing, which a box of
		// no size does when absolutely or fixed positioned: in the flow, an empty inline-block holds its
		// line open, a block takes its margins and those of its children collapsing through it, a flex or
		// grid item its gap, a float its margins, and a box scaled to nothing its layout size; an element
		// with display: contents has no box: its opacity applies to nothing, and its visibility is
		// inherited by its children, which are tested on their own boxes
		if (!hidden && display != "contents" && (position == "absolute" || position == "fixed") && (opacity == "0" || visibility == "hidden") && element.getBoundingClientRect) {
			const boundingRect = element.getBoundingClientRect();
			hidden = !boundingRect.width && !boundingRect.height && BOX_EFFECT_PROPERTIES.every(property => ["none", ""].includes(computedStyle.getPropertyValue(property)));
		}
	}
	return Boolean(hidden);
}

function postProcessDoc(doc: Document, markedElements?: Element[] | NodeListOf<Element>, invalidElements?: Map<Element, Element>): void {
	removeNestingMarkers(doc);
	doc.querySelectorAll("style[" + CUSTOM_STYLESHEET_ATTRIBUTE_NAME + "]").forEach(element => element.remove());
	doc.querySelectorAll("[" + DISABLED_NOSCRIPT_ATTRIBUTE_NAME + "]").forEach(element => {
		element.textContent = element.getAttribute(DISABLED_NOSCRIPT_ATTRIBUTE_NAME);
		element.removeAttribute(DISABLED_NOSCRIPT_ATTRIBUTE_NAME);
	});
	doc.querySelectorAll("meta[disabled-http-equiv]").forEach(element => {
		element.setAttribute("http-equiv", element.getAttribute("disabled-http-equiv"));
		element.removeAttribute("disabled-http-equiv");
	});
	if (doc.head) {
		doc.head.querySelectorAll("*:not(base):not(link):not(meta):not(noscript):not(script):not(style):not(template):not(title)").forEach(element => element.removeAttribute("hidden"));
	}
	if (!markedElements) {
		const singleFileAttributes = [REMOVED_CONTENT_ATTRIBUTE_NAME, HIDDEN_FRAME_ATTRIBUTE_NAME, HIDDEN_CONTENT_ATTRIBUTE_NAME, PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME, IMAGE_ATTRIBUTE_NAME, POSTER_ATTRIBUTE_NAME, VIDEO_ATTRIBUTE_NAME, CANVAS_ATTRIBUTE_NAME, INPUT_VALUE_ATTRIBUTE_NAME, INPUT_CHECKED_ATTRIBUTE_NAME, SHADOW_ROOT_ATTRIBUTE_NAME, SLOT_ATTRIBUTE_NAME, ASSIGNED_SLOT_ATTRIBUTE_NAME, STYLESHEET_ATTRIBUTE_NAME, LINK_STYLESHEET_ATTRIBUTE_NAME, DISABLED_STYLESHEET_ATTRIBUTE_NAME, APPLIED_STYLESHEET_ATTRIBUTE_NAME, ASYNC_SCRIPT_ATTRIBUTE_NAME];
		markedElements = doc.querySelectorAll(singleFileAttributes.map(name => "[" + name + "]").join(","));
	}
	markedElements.forEach(element => {
		element.removeAttribute(REMOVED_CONTENT_ATTRIBUTE_NAME);
		element.removeAttribute(HIDDEN_CONTENT_ATTRIBUTE_NAME);
		element.removeAttribute(KEPT_CONTENT_ATTRIBUTE_NAME);
		element.removeAttribute(HIDDEN_FRAME_ATTRIBUTE_NAME);
		element.removeAttribute(PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME);
		element.removeAttribute(IMAGE_ATTRIBUTE_NAME);
		element.removeAttribute(POSTER_ATTRIBUTE_NAME);
		element.removeAttribute(VIDEO_ATTRIBUTE_NAME);
		element.removeAttribute(CANVAS_ATTRIBUTE_NAME);
		element.removeAttribute(INPUT_VALUE_ATTRIBUTE_NAME);
		element.removeAttribute(INPUT_CHECKED_ATTRIBUTE_NAME);
		element.removeAttribute(SHADOW_ROOT_ATTRIBUTE_NAME);
		element.removeAttribute(SLOT_ATTRIBUTE_NAME);
		element.removeAttribute(ASSIGNED_SLOT_ATTRIBUTE_NAME);
		element.removeAttribute(STYLESHEET_ATTRIBUTE_NAME);
		element.removeAttribute(LINK_STYLESHEET_ATTRIBUTE_NAME);
		element.removeAttribute(DISABLED_STYLESHEET_ATTRIBUTE_NAME);
		element.removeAttribute(APPLIED_STYLESHEET_ATTRIBUTE_NAME);
		element.removeAttribute(ASYNC_SCRIPT_ATTRIBUTE_NAME);
		element.removeAttribute(STYLE_ATTRIBUTE_NAME);
	});
	if (invalidElements) {
		invalidElements.forEach((placeholderElement, element) => placeholderElement.replaceWith(element));
	}
}

function markLinkStylesheets(doc: Document, markedElements: Element[]): HTMLLinkElement[] {
	const linkElements = Array.from(doc.querySelectorAll<HTMLLinkElement>("link[rel*=stylesheet]"));
	linkElements.forEach((linkElement, linkIndex) => {
		linkElement.setAttribute(LINK_STYLESHEET_ATTRIBUTE_NAME, String(linkIndex));
		markedElements.push(linkElement);
	});
	return linkElements;
}

// Marks the style and link elements of a document or a shadow root whose stylesheet does not apply,
// for the saved page to make inert: a disabled sheet, as a script can make one, and in a document a
// titled sheet of another stylesheet set than the preferred one, which the last Default-Style meta
// names, or else the first titled sheet that is not an alternate, disabled or not (Chrome reports none
// of this through sheet.disabled). An alternate of the preferred set applies and is marked for the
// saved page to keep as a plain stylesheet; one a script enabled looks like any other and is lost.
function markDisabledStylesheets(root: Document | ShadowRoot, markedElements: Element[]): void {
	const sheets = Array.from(root.styleSheets || []).filter(sheet => sheet.ownerNode && sheet.ownerNode.nodeType == ELEMENT_NODE_TYPE);
	const isAlternate = (sheet: CSSStyleSheet) => (sheet.ownerNode as Element).matches("link[rel~=alternate i]");
	let preferredSet;
	if (root.nodeType == DOCUMENT_NODE_TYPE) {
		const metaElements = (root as Document).querySelectorAll("meta[http-equiv=\"default-style\" i][content]");
		const titledSheet = sheets.find(sheet => sheet.title && !isAlternate(sheet));
		preferredSet = metaElements.length ? metaElements[metaElements.length - 1].getAttribute("content") : titledSheet && titledSheet.title;
	}
	sheets.forEach(sheet => {
		const element = sheet.ownerNode as Element;
		if (sheet.disabled || (sheet.title && preferredSet !== undefined && sheet.title != preferredSet)) {
			element.setAttribute(DISABLED_STYLESHEET_ATTRIBUTE_NAME, "");
			markedElements.push(element);
		} else if (sheet.title && sheet.title == preferredSet && isAlternate(sheet)) {
			element.setAttribute(APPLIED_STYLESHEET_ATTRIBUTE_NAME, "");
			markedElements.push(element);
		}
	});
}

function getSerializedCSSText(cssRule: CSSRule): string {
	return normalizeSerializedCSSText(cssRule.cssText);
}

function normalizeSerializedCSSText(cssText: string): string {
	return cssText.replace(REGEXP_INFINITE_FEATURE_VALUE, "$1$2" + MAX_FINITE_FEATURE_VALUE + "$3");
}

function getStylesheetsData(doc: Document, markedElements: Element[]): string[] {
	if (doc) {
		const contents = [];
		doc.querySelectorAll("style").forEach((styleElement, styleIndex) => {
			try {
				if (!styleElement.sheet.disabled) {
					const tempStyleElement = doc.createElement("style");
					tempStyleElement.textContent = styleElement.textContent;
					doc.body.appendChild(tempStyleElement);
					const stylesheet = tempStyleElement.sheet;
					tempStyleElement.remove();
					const textContentStylesheet = Array.from(stylesheet.cssRules).map(cssRule => cssRule.cssText).join("\n");
					const sheetStylesheet = Array.from(styleElement.sheet.cssRules).map(cssRule => cssRule.cssText).join("\n");
					if (!stylesheet || textContentStylesheet != sheetStylesheet) {
						styleElement.setAttribute(STYLESHEET_ATTRIBUTE_NAME, String(styleIndex));
						markedElements.push(styleElement);
						contents[styleIndex] = hooksFrames.getStylesheetText(styleElement) || normalizeSerializedCSSText(sheetStylesheet);
					}
				}
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		});
		return contents;
	}
}

// whether the browser makes a stylesheet of a style element: only when its type is absent, empty or
// text/css in any case, while one of text/less, or of text/css with a parameter, holds data for scripts
function isCSSStyleElement(styleElement: Element): boolean {
	const type = styleElement.getAttribute("type");
	return !type || type.toLowerCase() == "text/css";
}

// The image removeAlternativeImages keeps for an img, out of the source set the browser displayed
// currentSrc from: the first <source> of the picture whose media matches and whose srcset lists
// it, else the img's own srcset, with its src as a 1x candidate when the srcset has neither a 1x
// one nor a width descriptor, which is when the browser counts it. Nothing when the browser
// displayed the img from elsewhere, such as a src a script set, or when it has no srcset.
function getKeptImage(win: Window, imageElement: HTMLImageElement, currentSrc: string): KeptImage {
	const baseURI = imageElement.ownerDocument.baseURI;
	const pictureElement = imageElement.parentElement;
	const sourceElements = pictureElement && pictureElement.tagName.toUpperCase() == "PICTURE" ? Array.from(pictureElement.querySelectorAll(":scope > source")) : [];
	const sourceSets = sourceElements
		.filter(sourceElement => !sourceElement.getAttribute("media") || win.matchMedia(sourceElement.getAttribute("media")).matches)
		.map(element => ({ element, candidates: getSrcsetCandidates(element.getAttribute("srcset"), baseURI) }));
	if (imageElement.hasAttribute("srcset")) {
		const candidates = getSrcsetCandidates(imageElement.getAttribute("srcset"), baseURI);
		const src = resolveURL(imageElement.getAttribute("src"), baseURI);
		if (src && !candidates.some(candidate => candidate.w || density(candidate) == 1)) {
			candidates.push({ url: src, d: 1 });
		}
		sourceSets.push({ element: imageElement, candidates });
	}
	const sourceSet = sourceSets.find(({ candidates }) => candidates.some(candidate => candidate.url == currentSrc));
	if (sourceSet) {
		const largest = largestCandidate(sourceSet.candidates);
		const kept: KeptImage = { url: largest.url, w: largest.w, d: largest.d };
		if (largest.w) {
			kept.sizes = sourceSet.element.getAttribute("sizes");
		}
		if (sourceSet.element != imageElement && (sourceSet.element.hasAttribute("width") || sourceSet.element.hasAttribute("height"))) {
			kept.source = { width: sourceSet.element.getAttribute("width"), height: sourceSet.element.getAttribute("height") };
		}
		return kept;
	}
}

// The candidate of a source set with the most pixels: the largest width descriptor when any
// candidate has one, else the largest density. The first of equals, which is the one the browser
// keeps.
function largestCandidate(candidates: SrcsetCandidate[]): SrcsetCandidate {
	const measure = candidates.some(candidate => candidate.w) ? (candidate: SrcsetCandidate) => candidate.w || 0 : density;
	return candidates.reduce((largest, candidate) => measure(candidate) > measure(largest) ? candidate : largest);
}

// The density of a candidate without a width descriptor, 1 when it has no descriptor.
function density(candidate: SrcsetCandidate): number {
	return candidate.d == null ? 1 : candidate.d;
}

// The candidates of a srcset with their URLs resolved against the document, without those whose
// URL does not resolve and those the browser drops: one with a descriptor it does not parse, which
// the parser keeps with the descriptors verbatim, or with a height and no width; none for a srcset
// that does not parse.
function getSrcsetCandidates(srcset: string, baseURI: string): SrcsetCandidate[] {
	const candidates = [];
	if (srcset) {
		try {
			srcsetParser.process(srcset).forEach(candidate => {
				const url = resolveURL(candidate.url, baseURI);
				if (url && !candidate.descriptors && (candidate.w || !candidate.h)) {
					candidates.push({ ...candidate, url });
				}
			});
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
	return candidates;
}

// The absolute form of a URL, or nothing when it does not resolve or is absent.
function resolveURL(url: string, baseURI: string): string {
	if (url) {
		try {
			return new URL(url, baseURI).href;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
}

function getSize(win: Window, imageElement: HTMLImageElement, computedStyle?: CSSStyleDeclaration): { pxWidth: number, pxHeight: number } {
	let pxWidth = imageElement.naturalWidth;
	let pxHeight = imageElement.naturalHeight;
	if (!pxWidth && !pxHeight) {
		const noStyleAttribute = imageElement.getAttribute("style") == null;
		computedStyle = computedStyle || getComputedStyle(win, imageElement);
		if (computedStyle) {
			let removeBorderWidth = false;
			if (computedStyle.getPropertyValue("box-sizing") == "content-box") {
				const boxSizingValue = imageElement.style.getPropertyValue("box-sizing");
				const boxSizingPriority = imageElement.style.getPropertyPriority("box-sizing");
				const clientWidth = imageElement.clientWidth;
				imageElement.style.setProperty("box-sizing", "border-box", "important");
				removeBorderWidth = imageElement.clientWidth != clientWidth;
				if (boxSizingValue) {
					imageElement.style.setProperty("box-sizing", boxSizingValue, boxSizingPriority);
				} else {
					imageElement.style.removeProperty("box-sizing");
				}
			}
			let paddingLeft, paddingRight, paddingTop, paddingBottom, borderLeft, borderRight, borderTop, borderBottom;
			paddingLeft = getWidth("padding-left", computedStyle);
			paddingRight = getWidth("padding-right", computedStyle);
			paddingTop = getWidth("padding-top", computedStyle);
			paddingBottom = getWidth("padding-bottom", computedStyle);
			if (removeBorderWidth) {
				borderLeft = getWidth("border-left-width", computedStyle);
				borderRight = getWidth("border-right-width", computedStyle);
				borderTop = getWidth("border-top-width", computedStyle);
				borderBottom = getWidth("border-bottom-width", computedStyle);
			} else {
				borderLeft = borderRight = borderTop = borderBottom = 0;
			}
			pxWidth = Math.max(0, imageElement.clientWidth - paddingLeft - paddingRight - borderLeft - borderRight);
			pxHeight = Math.max(0, imageElement.clientHeight - paddingTop - paddingBottom - borderTop - borderBottom);
			if (noStyleAttribute) {
				imageElement.removeAttribute("style");
			}
		}
	}
	return { pxWidth, pxHeight };
}

function getWidth(styleName: string, computedStyle: CSSStyleDeclaration): number {
	if (computedStyle.getPropertyValue(styleName).endsWith("px")) {
		return parseFloat(computedStyle.getPropertyValue(styleName));
	}
}

function getFontsData(doc: Document): FontFaceData[] {
	return hooksFrames.getFontsData(doc);
}

function getWorkletsData(doc: Document): WorkletData[] {
	return hooksFrames.getWorkletsData(doc);
}

function serialize(doc: Document): string {
	const docType: DocumentType & { internalSubset?: string } = doc.doctype;
	let docTypeString = "";
	if (docType) {
		docTypeString = "<!DOCTYPE " + docType.nodeName;
		if (docType.publicId) {
			docTypeString += " PUBLIC \"" + docType.publicId + "\"";
			if (docType.systemId) {
				docTypeString += " \"" + docType.systemId + "\"";
			}
		} else if (docType.systemId) {
			docTypeString += " SYSTEM \"" + docType.systemId + "\"";
		} if (docType.internalSubset) {
			docTypeString += " [" + docType.internalSubset + "]";
		}
		docTypeString += "> ";
	}
	return docTypeString + doc.documentElement.outerHTML;
}

function removeQuotes(string: string): string {
	if (string.match(REGEXP_SIMPLE_QUOTES_STRING)) {
		string = string.replace(REGEXP_SIMPLE_QUOTES_STRING, "$1");
	} else {
		string = string.replace(REGEXP_DOUBLE_QUOTES_STRING, "$1");
	}
	return string.trim();
}

function getFontWeight(weight: string): string {
	return FONT_WEIGHTS[weight.toLowerCase().trim()] || weight;
}

function getFontStretch(stretch: string): string {
	return FONT_STRETCHES[stretch] || stretch;
}

function getStylesheetsInCascadeOrder(stylesheets: Stylesheets | StylesheetInfo[]): StylesheetEntry[] {
	const entries: StylesheetEntry[] = [];
	const entriesByRules = new Map<List<CssNode>, StylesheetEntry>();
	stylesheets.forEach((stylesheetInfo, key) => {
		const entry = { stylesheetInfo, key, index: entries.length };
		entries.push(entry);
		if (stylesheetInfo.stylesheet && stylesheetInfo.stylesheet.children) {
			entriesByRules.set(stylesheetInfo.stylesheet.children, entry);
		}
	});
	const importedEntries = new Set();
	entries.forEach(entry => getImportedStylesheetEntries(entry, entriesByRules).forEach(importedEntry => importedEntries.add(importedEntry)));
	const orderedEntries = [];
	const visitedEntries: Set<StylesheetEntry> = new Set();
	entries
		.filter(entry => !importedEntries.has(entry))
		.forEach(entry => addStylesheetEntry(entry, entriesByRules, orderedEntries, visitedEntries));
	entries
		.filter(entry => !visitedEntries.has(entry))
		.forEach(entry => addStylesheetEntry(entry, entriesByRules, orderedEntries, visitedEntries));
	return orderedEntries;
}

function addStylesheetEntry(entry: StylesheetEntry, entriesByRules: Map<List<CssNode>, StylesheetEntry>, orderedEntries: StylesheetEntry[], visitedEntries: Set<StylesheetEntry>): void {
	if (!visitedEntries.has(entry)) {
		visitedEntries.add(entry);
		getImportedStylesheetEntries(entry, entriesByRules).forEach(importedEntry => addStylesheetEntry(importedEntry, entriesByRules, orderedEntries, visitedEntries));
		orderedEntries.push(entry);
	}
}

function getImportedStylesheetEntries(entry: StylesheetEntry, entriesByRules: Map<List<CssNode>, StylesheetEntry>): StylesheetEntry[] {
	const importedEntries: StylesheetEntry[] = [];
	const stylesheet = entry.stylesheetInfo.stylesheet;
	if (stylesheet && stylesheet.children) {
		stylesheet.children.forEach(ruleData => {
			if (ruleData.type == "Atrule" && ruleData.name == "import" && ruleData.prelude && ruleData.prelude.children && ruleData.prelude.children.head) {
				const importedEntry = entriesByRules.get((ruleData.prelude.children.head.data as Url).importedChildren);
				if (importedEntry) {
					importedEntries.push(importedEntry);
				}
			}
		});
	}
	return importedEntries;
}

function getContentSize(content: BlobPart): number {
	return new Blob([content]).size;
}

async function getDataURI(blob: Blob): Promise<string> {
	if (FileReader) {
		const reader = new FileReader();
		reader.readAsDataURL(blob);
		return new Promise((resolve, reject) => {
			reader.addEventListener("load", () => resolve(reader.result as string), false);
			reader.addEventListener("error", reject, false);
		});
	} else {
		const bytes = new Uint8Array(await blob.arrayBuffer());
		let content = "";
		for (let offset = 0; offset < bytes.length; offset += 8192) {
			content += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
		}
		return "data:" + (blob.type || "application/octet-stream") + ";base64," + btoa(content);
	}
}

async function digest(algo: string, text: string | Uint8Array<ArrayBuffer> | ArrayBuffer): Promise<string> {
	try {
		const data = typeof text == "string" ? new TextEncoder().encode(text) : text instanceof Uint8Array ? text : new Uint8Array(text);
		const hash = globalThis.crypto && crypto.subtle ? await crypto.subtle.digest(algo, data) : sha.digest(algo, data);
		return hex(hash);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return "";
	}
}

// https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest
function hex(buffer: ArrayBuffer): string {
	const hexCodes = [];
	const view = new DataView(buffer);
	for (let i = 0; i < view.byteLength; i += 4) {
		const value = view.getUint32(i);
		const stringValue = value.toString(16);
		const padding = "00000000";
		const paddedValue = (padding + stringValue).slice(-padding.length);
		hexCodes.push(paddedValue);
	}
	return hexCodes.join("");
}

// Native flat() removes one nesting level; the fallback removes all levels.
function flatten<T>(array: T[][]): T[];
function flatten<T>(array: (T | T[])[]): T[];
function flatten(array: unknown[]): unknown[] {
	return array.flat ? array.flat() : array.reduce<unknown[]>((a, b) => a.concat(Array.isArray(b) ? flatten(b) : b), []);
}

function getVideoLinkOffset(doc: Document, element: Element, blockLevel: boolean): { top: number, left: number } {
	const offset = { top: 0, left: 0 };
	if (element.parentNode) {
		const probeElement = doc.createElement("a");
		probeElement.style.setProperty("position", "absolute", "important");
		probeElement.style.setProperty("margin", "0", "important");
		probeElement.style.setProperty("padding", "0", "important");
		probeElement.style.setProperty("border", "0", "important");
		probeElement.style.setProperty("width", "0", "important");
		probeElement.style.setProperty("height", "0", "important");
		if (blockLevel) {
			probeElement.style.setProperty("display", "block", "important");
		}
		element.insertAdjacentElement("beforebegin", probeElement);
		const probeRect = probeElement.getBoundingClientRect();
		const elementRect = element.getBoundingClientRect();
		offset.top = Math.round(elementRect.top - probeRect.top);
		offset.left = Math.round(elementRect.left - probeRect.left);
		probeElement.remove();
	}
	return offset;
}

function getComputedStyle(win: Window, element: Element, pseudoElement?: string): CSSStyleDeclaration {
	try {
		return win.getComputedStyle(element, pseudoElement);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function parseDocContent(content: string, baseURI?: string): Document {
	const doc = (new DOMParser()).parseFromString(content, "text/html");
	if (!doc.head) {
		doc.documentElement.insertBefore(doc.createElement("HEAD"), doc.body);
	}
	let baseElement = doc.querySelector("base");
	if (!baseElement || !baseElement.getAttribute("href")) {
		if (baseElement) {
			baseElement.remove();
		}
		baseElement = doc.createElement("base");
		baseElement.setAttribute("href", baseURI);
		doc.head.insertBefore(baseElement, doc.head.firstChild);
	}
	return doc;
}
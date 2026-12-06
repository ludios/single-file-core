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

import {
	normalizeFontFamily,
	getFontWeight,
	getFontStretch,
	getStylesheetsInCascadeOrder,
	getDataURI
} from "./../helper.ts";
import { serialize as serializeSrcset } from "./../../vendor/html-srcset-parser.js";
import { getNestedChildren } from "./../../modules/css-nested-rules.ts";
import { decodeName } from "./../../modules/css-identifier.ts";
import type { Atrule, CssNode, DeclarationList, FunctionNode, List, StyleSheet, Url, Value } from "./../../vendor/css-tree.js";
import type { SrcsetCandidate } from "./../../vendor/html-srcset-parser.js";
import type { AdditionalPageData, BinaryResource, CanvasInfo, CaptureOptions, CssNodeProbe, FrameData, PageData, Resources, StylesheetInfo, StylesheetReferrer, Stylesheets } from "./../types.ts";
import type { FetchResponse, Util } from "./../util.ts";
import type { BatchRequest } from "./../index.ts";

const DATA_URI_PREFIX = "data:";
const SUPPORTS_KEYWORD = "supports";
const ABOUT_BLANK_URI = "about:blank";
const REGEXP_URL_HASH = /(#.+?)$/;
const BLOB_URI_PREFIX = "blob:";
const HTTP_URI_PREFIX = /^https?:\/\//;
const FILE_URI_PREFIX = /^file:\/\//;
const EXTENSION_URI_PREFIX = /^(chrome|moz|safari-web)-extension:\/\//;
const EMPTY_URL = /^https?:\/\/+\s*$/;
const NOT_EMPTY_URL = /^(https?:\/\/|file:\/\/|blob:|(chrome|moz|safari-web)-extension:\/\/).+/;
const REFERRER_POLICY_ELEMENTS = ["IMG", "LINK", "SCRIPT"];
const UTF8_CHARSET = "utf-8";
const REGEXP_URL_FUNCTION = /(url|local|-sf-url-original)\(.*?\)\s*(,|$)/g;
const REGEXP_URL_SIMPLE_QUOTES_FN = /url\s*\(\s*'(.*?)'\s*\)/i;
const REGEXP_URL_DOUBLE_QUOTES_FN = /url\s*\(\s*"(.*?)"\s*\)/i;
const REGEXP_URL_NO_QUOTES_FN = /url\s*\(\s*(.*?)\s*\)/i;
const REGEXP_SIMPLE_QUOTES_STRING = /^'(.*?)'$/;
const REGEXP_DOUBLE_QUOTES_STRING = /^"(.*?)"$/;
const REGEXP_URL_FUNCTION_WOFF = /^url\(\s*["']?data:font\/(woff2?)/;
const REGEXP_URL_FUNCTION_WOFF_ALT = /^url\(\s*["']?data:application\/x-font-(woff)/;
const REGEXP_FONT_FORMAT = /\.([^.?#]+)((\?|#).*?)?$/;
const REGEXP_FONT_FORMAT_VALUE = /format\(\s*([^)]*?)\s*\)/;
const REGEXP_FONT_TECH_VALUE = /tech\(\s*([^)]*?)\s*\)/;
const REGEXP_FONT_FORMAT_SUPPORTS = /^(\S+)\s+supports\s+(.+)$/;
const REGEXP_FONT_SRC = /(.*?)\s*,?$/;
const REGEXP_URL_FUNCTION_START = /url\(/i;
const REGEXP_OUTER_WHITESPACE = /^[ \t\n\r\f]+|(?<!\\)[ \t\n\r\f]+$/g;
const CUSTOM_PROPERTY_PREFIX = "--";
const VAR_FUNCTION_NAME = "var";
const MEDIA_ALL = "all";
const Blob = globalThis.Blob;
const atob = globalThis.atob;
const TextDecoder = globalThis.TextDecoder;
const Uint8Array = globalThis.Uint8Array;
const Image = globalThis.Image;
const OffscreenCanvas = globalThis.OffscreenCanvas;
const DEFAULT_IMAGE_QUALITY = 0.8;
const UNLINKED_IMAGE_TAG_NAMES = ["OBJECT", "EMBED"];
const LINKED_IMAGES_CSP_SOURCES = " http: https:";
const BASE64_DATA_URI_MARKER = ";base64,";
const PNG_CONTENT_TYPE = "image/png";
const JPEG_CONTENT_TYPE = "image/jpeg";
const WEBP_CONTENT_TYPE = "image/webp";
const PNG_SIGNATURE_LENGTH = 8;
const PNG_CHUNK_HEADER_LENGTH = 8;
const PNG_CHUNK_CRC_LENGTH = 4;
const PNG_ANIMATION_CHUNK_TYPE = "acTL";
const PNG_IMAGE_DATA_CHUNK_TYPE = "IDAT";
const WEBP_FIRST_CHUNK_OFFSET = 12;
const WEBP_EXTENDED_CHUNK_TYPE = "VP8X";
const WEBP_FLAGS_OFFSET = 20;
const WEBP_ANIMATION_FLAG = 2;
const WEBP_HEADER_BASE64_LENGTH = 28;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";
const SKIPPED_TOP_LEVEL_NODE_TYPES = new Set(["Comment", "CDO", "CDC"]);
const PRELUDE_ENDING_AT_RULE_NAMES = new Set(["media", "supports", "container", "layer", "scope", "starting-style", "font-face", "keyframes", "-webkit-keyframes", "page", "property", "counter-style", "font-feature-values", "font-palette-values", "position-try", "view-transition"]);
const SVG_ROOT_ID_PREFIX = "sf-svg-";
const CSS_ESCAPE_CHARACTER = "\\";
const CSS_COMMENT_END = "*/";
const CSS_URL_END = ")";
const CSS_COMMENT_MIN_LENGTH = 4;
const CSS_BLOCK_END = "}";
const CSS_STATEMENT_END = ";";
const CSS_EMPTY_BLOCK = "{}";
const CSS_UNMATCHED_BLOCK_END = "]";

let util: Util, cssTree: CssTree;

export {
	getProcessorHelperCommonClass,
	getUpdatedResourceContent,
	normalizeURL,
	matchCharsetEquals,
	getCharset,
	getUrlFunctions,
	getImportFunctions,
	closeStylesheetContent,
	isDataURL,
	replaceOriginalURLs,
	testIgnoredPath,
	testValidPath,
	testValidURL,
	getLinkedImageURL,
	isLinkedImageURL,
	getLinkedImagesCSPSources,
	resizeImage,
	toDataURI,
	getReferrerPolicy,
	getStylesheetReferrer,
	getImportedSupportsCondition,
	isLinkElement,
	getURLHash,
	getSVGFragmentContent,
	getSVGFragmentDataURI
};
export type {
	FontSource,
	FontFaceGlyphRanges,
	FontStats,
	ProcessorHelperCommon,
	StylesheetReferrer
};

type FontStats = { rules: { processed: number; discarded: number }; fonts: { processed: number; discarded: number } };

type CssTree = typeof import("./../../vendor/css-tree.js");

// One @font-face src entry, with FontFace load status and fetched content type when available.
interface FontSource {
	src: string;
	fontUrl?: string;
	format?: string;
	tech?: string;
	contentType?: string;
	valid?: boolean;
}

// The url() sources of a @font-face rule and the ranges of the characters drawn with its family, null
// when they cannot be known.
interface FontFaceGlyphRanges {
	urlNodes: Url[];
	ranges: [number, number][] | null;
}

// @font-face rules grouped by media, supports, and layer, with earlier duplicates marked.
interface FontsDetails {
	fonts: Map<Atrule, FontSource[]>;
	medias: Map<string, FontsDetails>;
	supports: Map<string, FontsDetails>;
	layers: Map<string, FontsDetails>;
	repeatedFonts: Set<Atrule>;
}

function getProcessorHelperCommonClass(utilInstance: Util, cssTreeInstance: CssTree): typeof ProcessorHelperCommon {
	util = utilInstance;
	cssTree = cssTreeInstance;
	return ProcessorHelperCommon;
}

abstract class ProcessorHelperCommon {
	// implemented by the subclasses in processor-helper.ts and processor-helper-inline.ts
	abstract processAttribute(doc: Document, resourceElements: Iterable<Element>, attributeName: string, baseURI: string, options: CaptureOptions, expectedType: string, resources: Resources, removeElementIfMissing: boolean, batchRequest: BatchRequest): Promise<void>;
	abstract processStyle(ruleData: CssNode, options: CaptureOptions, resources: Resources, batchRequest: BatchRequest): Promise<void>;
	abstract processFont(resourceURL: string, urlNode: Url, originalResourceURL: string, baseURI: string, options: CaptureOptions, resources: Resources, batchRequest: BatchRequest): Promise<void>;
	abstract processImageSrcset(resourceURL: string, srcsetValue: SrcsetCandidate, options: CaptureOptions, resources: Resources, batchRequest: BatchRequest, resourceElement: Element): Promise<string>;
	abstract processFontFaceRule(ruleData: Atrule, fontInfo: FontSource[], fontResources: Resources["fonts"], fontTests: Map<string, boolean>, stats: FontStats): Promise<boolean>;
	// what the Processor calls, with the archive mode's parameters; the inline mode takes fewer
	abstract resolveStylesheets(element: HTMLStyleElement | HTMLLinkElement, stylesheetInfo: StylesheetInfo, stylesheets: Stylesheets, baseURI: string, options: CaptureOptions, workStyleElement: HTMLStyleElement, resources?: Resources): Promise<void>;
	abstract resolveStylesheetElement(element: HTMLStyleElement | HTMLLinkElement, stylesheetInfo: StylesheetInfo, stylesheets: Stylesheets, baseURI: string, options: CaptureOptions, workStyleElement: HTMLStyleElement, resources?: Resources): Promise<void>;
	abstract replaceStylesheets(doc: Document, stylesheets: Stylesheets, options: CaptureOptions, resources?: Resources): void;
	abstract processFrame(frameElement: Element, pageData: PageData, options: CaptureOptions, resources?: Resources, frameWindowId?: string, frameData?: FrameData): void;
	abstract processScript(element: Element, resourceURL: string, options: CaptureOptions, charset: string, batchRequest: BatchRequest, resources?: Resources): Promise<void>;
	abstract processWorklet(scriptElement: HTMLScriptElement, resourceURL: string, workletOptions: unknown, options: CaptureOptions, charset: string, batchRequest: BatchRequest, resources?: Resources): Promise<void>;
	abstract generateStylesheetContent(stylesheet: CssNode, options: CaptureOptions): string;
	abstract getAdditionalPageData(doc: Document, content: string, resources: Resources): AdditionalPageData;
	abstract setMetaCSP(metaElement: HTMLMetaElement, options: CaptureOptions): void;
	abstract removeUnusedStylesheets(doc: Document): void;
	abstract groupDuplicateFonts(stylesheets: Stylesheets, fonts: Resources["fonts"], options: CaptureOptions): void;
	abstract removeUnusedGlyphs(stylesheets: Stylesheets, fonts: Resources["fonts"], options: CaptureOptions): Promise<void>;
	abstract groupDuplicateImages(doc: Document, stylesheets: Stylesheets, styles: Map<Element, DeclarationList>, images: Map<number | string, BinaryResource>): void;

	async processPageResources(doc: Document, baseURI: string, options: CaptureOptions, resources: Resources, batchRequest: BatchRequest): Promise<void> {
		const processAttributeArgs: [string, string, boolean?][] = [
			["link[href][rel*=\"icon\"]", "href", true],
			["object[type=\"image/svg+xml\"], object[type=\"image/svg-xml\"], object[data*=\".svg\"]", "data"],
			["img[src], input[src][type=image]", "src"],
			["embed[src*=\".svg\"]", "src"],
			["video[poster]", "poster"],
			["*[background]", "background"],
			["image, feImage", "xlink:href"],
			["image, feImage", "href"]
		];
		let resourcePromises = processAttributeArgs.map(([selector, attributeName, removeElementIfMissing]) =>
			this.processAttribute(doc, doc.querySelectorAll(selector), attributeName, baseURI, options, "image", resources, removeElementIfMissing, batchRequest)
		);
		resourcePromises = resourcePromises.concat([
			this.processXLinks(doc.querySelectorAll("use"), doc, baseURI, options, batchRequest, "xlink:href"),
			this.processXLinks(doc.querySelectorAll("use"), doc, baseURI, options, batchRequest, "href"),
			this.processSrcset(doc.querySelectorAll("img[srcset], source[srcset]"), baseURI, options, resources, batchRequest)
		]);
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("object[data*=\".pdf\"]"), "data", baseURI, options, null, resources, false, batchRequest));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("embed[src*=\".pdf\"]"), "src", baseURI, options, null, resources, false, batchRequest));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("audio[src], audio > source[src]"), "src", baseURI, options, "audio", resources, false, batchRequest));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("video[src], video > source[src]"), "src", baseURI, options, "video", resources, false, batchRequest));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("audio track[src], video track[src]"), "src", baseURI, options, null, resources, false, batchRequest));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("model[src], model > source[src]"), "src", baseURI, options, "model", resources, false, batchRequest));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("model[environmentmap]"), "environmentmap", baseURI, options, "model", resources, false, batchRequest));
		await Promise.all(resourcePromises);
		if (options.saveFavicon) {
			this.processShortcutIcons(doc);
		}
	}

	async processXLinks(resourceElements: NodeListOf<Element>, doc: Document, baseURI: string, options: CaptureOptions, batchRequest: BatchRequest, attributeName: string): Promise<void> {
		await Promise.all(Array.from(resourceElements).map(async resourceElement => {
			let originalResourceURL = resourceElement.getAttribute(attributeName);
			if (originalResourceURL == null) {
				attributeName = "href";
				originalResourceURL = resourceElement.getAttribute(attributeName);
			}
			if (options.saveOriginalURLs && !isDataURL(originalResourceURL)) {
				resourceElement.setAttribute("data-sf-original-href", originalResourceURL);
			}
			let resourceURL = normalizeURL(originalResourceURL);
			if (testValidPath(resourceURL) && !testIgnoredPath(resourceURL)) {
				resourceElement.setAttribute(attributeName, util.EMPTY_RESOURCE);
				if (!options.blockImages) {
					try {
						resourceURL = util.resolveURL(resourceURL, baseURI);
						// eslint-disable-next-line no-unused-vars
					} catch (error) {
						// ignored
					}
					if (testValidURL(resourceURL)) {
						const hashMatch = originalResourceURL.match(REGEXP_URL_HASH);
						if (originalResourceURL.startsWith(baseURI + "#")) {
							resourceElement.setAttribute(attributeName, hashMatch[0]);
						} else {
							const response = await batchRequest.addURL(resourceURL, { expectedType: "image" });
							const svgDoc = util.parseSVGContent(response.content);
							if (hashMatch && hashMatch[0]) {
								const fragmentElement = getFragmentElement(svgDoc, hashMatch[0]);
								if (fragmentElement) {
									resourceElement.setAttribute(attributeName, hashMatch[0]);
									insertReferencedElement(doc, resourceElement, fragmentElement);
								}
							} else {
								const rootElement = svgDoc.documentElement;
								if (rootElement && rootElement.localName == "svg") {
									const id = getUnusedId(doc, svgDoc);
									rootElement.setAttribute("id", id);
									resourceElement.setAttribute(attributeName, "#" + id);
									insertReferencedElement(doc, resourceElement, rootElement);
								}
							}
						}
					}
				}
			} else if (resourceURL == options.url) {
				resourceElement.setAttribute(attributeName, originalResourceURL.substring(resourceURL.length));
			}
		}));
	}

	async processStylesheet(cssRules: List<CssNodeProbe>, baseURI: string, options: CaptureOptions, resources: Resources, batchRequest: BatchRequest, fontFaceInvalid = false): Promise<void> {
		const promises = [];
		const removedRules = [];
		const processorHelper = this;
		for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
			const ruleData = cssRule.data;
			if (ruleData.type == "Atrule" && ruleData.name == "charset") {
				removedRules.push(cssRule);
			} else if (ruleData.block && ruleData.block.children) {
				if (ruleData.type == "Atrule" && decodeName(ruleData.name) == "font-face") {
					if (fontFaceInvalid) {
						removedRules.push(cssRule);
					} else {
						promises.push(processFontFaceRule(ruleData));
					}
				} else if (ruleData.type == "Rule") {
					removeFontFaceRules(ruleData.block.children);
					promises.push(processorHelper.processStyle(ruleData, options, resources, batchRequest));
				} else if (ruleData.type == "Atrule" && getNestedChildren(ruleData)) {
					promises.push(processorHelper.processStylesheet(ruleData.block.children, baseURI, options, resources, batchRequest, fontFaceInvalid || decodeName(ruleData.name) == "scope"));
				} else {
					promises.push(processorHelper.processStyle(ruleData, options, resources, batchRequest));
				}
			} else if (ruleData.type == "Declaration") {
				promises.push(processorHelper.processStyle(ruleData, options, resources, batchRequest));
			}
		}
		removedRules.forEach(cssRule => cssRules.remove(cssRule));
		await Promise.all(promises);

		async function processFontFaceRule(ruleData: Atrule): Promise<void> {
			const urls = getUrlFunctions(ruleData);
			await Promise.all(urls.map(async urlNode => {
				const originalResourceURL = urlNode.value;
				if (!options.blockFonts) {
					const resourceURL = normalizeURL(originalResourceURL);
					if (!testIgnoredPath(resourceURL) && testValidURL(resourceURL)) {
						await processorHelper.processFont(resourceURL, urlNode, originalResourceURL, baseURI, options, resources, batchRequest);
					}
				} else {
					urlNode.value = util.EMPTY_RESOURCE;
				}
			}));
		}
	}

	async processSrcset(resourceElements: NodeListOf<Element>, baseURI: string, options: CaptureOptions, resources: Resources, batchRequest: BatchRequest): Promise<void> {
		await Promise.all(Array.from(resourceElements).map(async (resourceElement: HTMLElement) => {
			const originSrcset = resourceElement.getAttribute("srcset");
			const srcset = util.parseSrcset(originSrcset);
			const originURL = resourceElement.dataset.singleFileOriginURL;
			delete resourceElement.dataset.singleFileOriginURL;
			if (options.saveOriginalURLs && !isDataURL(originSrcset)) {
				resourceElement.setAttribute("data-sf-original-srcset", originSrcset);
			}
			if (options.blockImages && options.linkBlockedImages) {
				const newSrcset = srcset
					.map(srcsetValue => {
						const linkedImageURL = getLinkedImageURL(resourceElement, normalizeURL(srcsetValue.url), baseURI, options);
						return Object.assign({}, srcsetValue, { url: linkedImageURL && linkedImageURL + getURLHash(srcsetValue.url) });
					})
					.filter(srcsetValue => srcsetValue.url)
					.map(srcsetValue => serializeSrcset([srcsetValue]))
					.join(", ");
				if (newSrcset) {
					resourceElement.setAttribute("srcset", newSrcset);
				} else {
					resourceElement.removeAttribute("srcset");
					resourceElement.removeAttribute("sizes");
				}
			} else if (!options.blockImages) {
				const srcsetValues = await Promise.all(srcset.map(async srcsetValue => {
					let resourceURL = normalizeURL(srcsetValue.url);
					if (!testIgnoredPath(resourceURL)) {
						if (testValidPath(resourceURL)) {
							try {
								resourceURL = util.resolveURL(resourceURL, baseURI);
								// eslint-disable-next-line no-unused-vars
							} catch (error) {
								// ignored
							}
							if (testValidURL(resourceURL)) {
								return this.processImageSrcset(resourceURL, srcsetValue, options, resources, batchRequest, resourceElement);
							} else {
								return "";
							}
						} else {
							return "";
						}
					} else {
						return serializeSrcset([Object.assign({}, srcsetValue, { url: resourceURL })]);
					}
				}));
				const newSrcset = srcsetValues.filter(srcsetValue => srcsetValue).join(", ");
				if (originURL && srcsetValues.every(srcsetValue => !srcsetValue || srcsetValue.startsWith(util.EMPTY_RESOURCE))) {
					// the one candidate removeAlternativeImages kept did not come back: the image the img displayed, stashed for this, is its src again
					resourceElement.removeAttribute("srcset");
					resourceElement.removeAttribute("sizes");
					resourceElement.setAttribute("src", originURL);
					await this.processAttribute(resourceElement.ownerDocument, [resourceElement], "src", baseURI, options, "image", resources, false, batchRequest);
				} else if (newSrcset) {
					resourceElement.setAttribute("srcset", newSrcset);
				} else {
					resourceElement.removeAttribute("srcset");
					resourceElement.removeAttribute("sizes");
					if (resourceElement.tagName.toUpperCase() == "IMG" && resourceElement.getAttribute("src") == null) {
						resourceElement.setAttribute("src", util.EMPTY_RESOURCE);
					}
				}
			} else {
				resourceElement.removeAttribute("srcset");
				resourceElement.removeAttribute("sizes");
			}
		}));
	}

	setAttributeEmpty(resourceElement: Element, attributeName: string, expectedType: string): void {
		if (expectedType == "video" || expectedType == "audio") {
			resourceElement.removeAttribute(attributeName);
		} else {
			resourceElement.setAttribute(attributeName, util.EMPTY_RESOURCE);
		}
	}

	async resizeCanvasImages(doc: Document, canvases: CanvasInfo[], options: CaptureOptions): Promise<void> {
		if (canvases && options.imageReductionFactor > 1) {
			await Promise.all(canvases.map(async canvasData => {
				if (canvasData && canvasData.dataURI) {
					canvasData.dataURI = await resizeImage(doc, canvasData.dataURI, options);
				}
			}));
		}
	}

	setBackgroundImage(element: HTMLElement | SVGElement, url: string, style: Record<string, string>): void {
		element.style.setProperty("background-blend-mode", "normal", "important");
		element.style.setProperty("background-clip", "content-box", "important");
		element.style.setProperty("background-position", style && style["background-position"] ? style["background-position"] : "center", "important");
		element.style.setProperty("background-color", style && style["background-color"] ? style["background-color"] : "transparent", "important");
		element.style.setProperty("background-image", url, "important");
		element.style.setProperty("background-size", style && style["background-size"] ? style["background-size"] : "100% 100%", "important");
		element.style.setProperty("background-origin", "content-box", "important");
		element.style.setProperty("background-repeat", "no-repeat", "important");
		element.style.setProperty("background-attachment", "scroll", "important");
	}

	async getStylesheetContent(resourceURL: string, options: CaptureOptions, stylesheetReferrer: StylesheetReferrer = {}): Promise<FetchResponse<string>> {
		const content = await util.getContent(resourceURL, {
			inline: !options.compressContent,
			maxResourceSize: options.maxResourceSize,
			maxResourceSizeEnabled: options.maxResourceSizeEnabled,
			validateTextContentType: true,
			frameId: options.frameId,
			charset: options.charset,
			resourceReferrer: options.resourceReferrer,
			stylesheetURL: stylesheetReferrer.stylesheetURL,
			stylesheetReferrerPolicy: stylesheetReferrer.stylesheetReferrerPolicy,
			baseURI: options.baseURI,
			blockMixedContent: options.blockMixedContent,
			expectedType: "stylesheet",
			acceptHeaders: options.acceptHeaders,
			networkTimeout: options.networkTimeout,
			manifestEntries: options.manifestEntries,
			resourceCounts: options.resourceCounts
		});
		if (!(matchCharsetEquals(content.data, content.charset) || matchCharsetEquals(content.data, options.charset))) {
			options = Object.assign({}, options, { charset: getCharset(content.data) });
			return util.getContent(resourceURL, {
				inline: !options.compressContent,
				maxResourceSize: options.maxResourceSize,
				maxResourceSizeEnabled: options.maxResourceSizeEnabled,
				validateTextContentType: true,
				frameId: options.frameId,
				charset: options.charset,
				resourceReferrer: options.resourceReferrer,
				stylesheetURL: stylesheetReferrer.stylesheetURL,
				stylesheetReferrerPolicy: stylesheetReferrer.stylesheetReferrerPolicy,
				baseURI: options.baseURI,
				blockMixedContent: options.blockMixedContent,
				expectedType: "stylesheet",
				acceptHeaders: options.acceptHeaders,
				networkTimeout: options.networkTimeout
			});
		} else {
			return content;
		}
	}

	getLiveStylesheetContent(element: HTMLLinkElement, options: CaptureOptions): string {
		const linkIndex = element.getAttribute(util.LINK_STYLESHEET_ATTRIBUTE_NAME);
		if (options.linkStylesheets && linkIndex !== null) {
			const liveElement: HTMLLinkElement = options.linkStylesheets[Number(linkIndex)];
			if (liveElement && liveElement.href == element.href) {
				try {
					const cssRules = liveElement.sheet && liveElement.sheet.cssRules;
					if (cssRules && cssRules.length) {
						return Array.from(cssRules).map(cssRule => cssRule.cssText).join("\n");
					}
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
		}
	}

	processShortcutIcons(doc: Document): void {
		let shortcutIcon = findShortcutIcon(Array.from(doc.querySelectorAll<HTMLLinkElement>("link[href][rel=\"shortcut icon\"]")));
		if (!shortcutIcon) {
			shortcutIcon = findShortcutIcon(Array.from(doc.querySelectorAll<HTMLLinkElement>("link[href][rel=\"icon\"]")));
		}
		if (!shortcutIcon) {
			shortcutIcon = findShortcutIcon(Array.from(doc.querySelectorAll<HTMLLinkElement>("link[href][rel*=\"icon\"]")));
			if (shortcutIcon) {
				shortcutIcon.rel = "shortcut icon";
			}
		}
		if (shortcutIcon) {
			doc.querySelectorAll("link[href][rel*=\"icon\"]").forEach(linkElement => {
				if (linkElement != shortcutIcon) {
					linkElement.remove();
				}
			});
		}
	}

	// Parses a stylesheet, or the declarations of a style attribute when context is "declarationList".
	// A custom property keeps its value as written, a Raw node without the whitespace around it: that
	// text is its computed value, which a style() container query compares whitespace included, and a
	// parsed value is regenerated with that whitespace collapsed. A value holding a url() is parsed
	// still, so that its resource is embedded, and so is the fallback of a var(), which css-tree also
	// leaves raw without the parseCustomProperty option. Content too large for css-tree to parse is
	// read as empty, so that the page is saved without it rather than not at all.
	parseStylesheet(content: string): StyleSheet;
	parseStylesheet(content: string, context: "declarationList"): DeclarationList;
	parseStylesheet(content: string, context = "stylesheet"): StyleSheet | DeclarationList {
		let stylesheet: StyleSheet | DeclarationList;
		try {
			stylesheet = cssTree.parse(content, { context }) as StyleSheet | DeclarationList;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			return cssTree.parse("", { context }) as StyleSheet | DeclarationList;
		}
		cssTree.walk(stylesheet, {
			visit: "Raw",
			enter(node, item, list) {
				if (node.type != "Raw") {
					return;
				}
				const declaration = this.declaration;
				if (declaration && declaration.value == node && declaration.property.startsWith(CUSTOM_PROPERTY_PREFIX)) {
					const value = REGEXP_URL_FUNCTION_START.test(node.value) && parseValue(node.value);
					if (value) {
						declaration.value = value;
					} else {
						node.value = node.value.replace(REGEXP_OUTER_WHITESPACE, "") || node.value;
					}
				} else if (list && this.function && decodeName(this.function.name) == VAR_FUNCTION_NAME) {
					const value = parseValue(node.value);
					if (value) {
						list.replace(item, list.createItem(value));
					}
				}
			}
		});
		return stylesheet;
	}

	replacePseudoClassDefined(stylesheet: CssNode): void {
		cssTree.walk(stylesheet, {
			enter: function (node, item, list) {
				if (node.type == "PseudoClassSelector" && node.name == "defined") {
					// :nth-child(n) is true for every element, the root too, and weighs one class like
					// :defined, but no structural pseudo-class may follow a pseudo-element, so
					// ::part(x):defined loses the class instead
					let previousItem = item.prev;
					while (previousItem && previousItem.data.type != "PseudoElementSelector") {
						previousItem = previousItem.prev;
					}
					if (previousItem) {
						list.remove(item);
					} else {
						list.replace(item, cssTree.parse(":nth-child(n)", { context: "selector" }).children.head);
					}
				}
			}
		});
	}

	// Removes the @import and @namespace rules the browser ignores, which inlining or saving would
	// bring into effect. Both apply at the top level of a sheet only, in the order @charset, @layer
	// statements, @import, @namespace (css-cascade-5, css-namespaces-3): a @layer statement after
	// an import or a namespace, and any other rule the browser accepts, ends the run, while comments,
	// an ignored import or namespace, and a rule the browser drops (an unknown at-rule, an invalid
	// selector, a @namespace without a namespace) count for nothing.
	removeIgnoredPreludeRules(stylesheet: StyleSheet): void {
		const honoredRules = new Set();
		let importAllowed = true, namespaceAllowed = true, layerStatementAllowed = true;
		for (let item = stylesheet.children.head; item && namespaceAllowed; item = item.next) {
			const node = item.data;
			const atrule = node.type == "Atrule" ? node : null;
			const name = atrule && decodeName(atrule.name);
			if (name == "import" || name == "namespace") {
				if (name == "import" ? importAllowed : hasNamespaceName(atrule)) {
					honoredRules.add(node);
					layerStatementAllowed = false;
					if (name == "namespace") {
						importAllowed = false;
					}
				}
			} else if (!(SKIPPED_TOP_LEVEL_NODE_TYPES.has(node.type) || name == "charset" || (name == "layer" && !atrule.block && layerStatementAllowed)) && isAcceptedRule(node)) {
				importAllowed = namespaceAllowed = false;
			}
		}
		cssTree.walk(stylesheet, {
			visit: "Atrule",
			enter: (node, item, list) => {
				const name = node.type == "Atrule" && decodeName(node.name);
				if ((name == "import" || name == "namespace") && !honoredRules.has(node)) {
					list.remove(item);
				}
			}
		});
	}

	resolveStylesheetURLs(stylesheet: CssNode, baseURI: string, workStylesheet: HTMLStyleElement, stylesheetReferrer?: StylesheetReferrer, stylesheetReferrers?: Map<string, StylesheetReferrer>): void {
		recoverFontFaceSources(stylesheet);
		const urls = getUrlFunctions(stylesheet);
		urls.map(urlNode => {
			const originalResourceURL = urlNode.value;
			let resourceURL = normalizeURL(originalResourceURL);
			if (!testIgnoredPath(resourceURL)) {
				workStylesheet.textContent = "tmp { content:\"" + resourceURL + "\"}";
				if (workStylesheet.sheet && workStylesheet.sheet.cssRules) {
					resourceURL = util.removeQuotes((workStylesheet.sheet.cssRules[0] as CSSStyleRule).style.getPropertyValue("content"));
				}
				if (!testIgnoredPath(resourceURL)) {
					if (!resourceURL || testValidPath(resourceURL)) {
						let resolvedURL: string;
						if (!originalResourceURL.startsWith("#")) {
							try {
								resolvedURL = util.resolveURL(resourceURL, baseURI);
								// eslint-disable-next-line no-unused-vars
							} catch (error) {
								// ignored
							}
						}
						if (testValidURL(resolvedURL)) {
							urlNode.value = resolvedURL + getURLHash(originalResourceURL);
							if (stylesheetReferrer && stylesheetReferrers && !stylesheetReferrers.has(normalizeURL(resolvedURL))) {
								stylesheetReferrers.set(normalizeURL(resolvedURL), stylesheetReferrer);
							}
						}
					} else {
						urlNode.value = util.EMPTY_RESOURCE;
					}
				}
			}
		});
	}

	async removeAlternativeFonts(doc: Document, stylesheets: Stylesheets, fonts: Resources["fonts"], fontTests: Map<string, boolean>): Promise<FontStats> {
		const fontsDetails = this.createFontsDetailsInfo();
		// Share parsing across sheets, but release embedded payloads when this pass finishes.
		const sourceLists = new Map<string, string[]>();
		const stats = { rules: { processed: 0, discarded: 0 }, fonts: { processed: 0, discarded: 0 } };
		const ruleScopes = new Map<Atrule, Element>();
		getStylesheetsInCascadeOrder(stylesheets).forEach(({ stylesheetInfo, index: sheetIndex }) => {
			if (stylesheetInfo.stylesheet) {
				if (stylesheetInfo.scope) {
					cssTree.walk(stylesheetInfo.stylesheet, { visit: "Atrule", enter: (node: Atrule) => ruleScopes.set(node, stylesheetInfo.scope) });
				}
				const cssRules = stylesheetInfo.stylesheet.children;
				if (cssRules) {
					stats.rules.processed += cssRules.size;
					stats.rules.discarded += cssRules.size;
					if (stylesheetInfo.mediaText && stylesheetInfo.mediaText != MEDIA_ALL) {
						const mediaFontsDetails = this.createFontsDetailsInfo();
						fontsDetails.medias.set("media-" + sheetIndex + "-" + stylesheetInfo.mediaText, mediaFontsDetails);
						this.getFontsDetails(doc, cssRules, sheetIndex, mediaFontsDetails, sourceLists);
					} else {
						this.getFontsDetails(doc, cssRules, sheetIndex, fontsDetails, sourceLists);
					}
				}
			}
		});
		processFontDetails(fontsDetails, getFontContentTypes(fonts));
		this.markRepeatedFontFaceRules(fontsDetails, ruleScopes, new Map());
		await Promise.all([...stylesheets].map(async ([, stylesheetInfo], sheetIndex) => {
			if (stylesheetInfo.stylesheet) {
				const cssRules = stylesheetInfo.stylesheet.children;
				const media = stylesheetInfo.mediaText;
				if (cssRules) {
					if (media && media != MEDIA_ALL) {
						await this.processFontFaceRules(cssRules, sheetIndex, fontsDetails.medias.get("media-" + sheetIndex + "-" + media), fonts, fontTests, stats);
					} else {
						await this.processFontFaceRules(cssRules, sheetIndex, fontsDetails, fonts, fontTests, stats);
					}
					stats.rules.discarded -= cssRules.size;
				}
			}
		}));
		return stats;
	}

	markRepeatedFontFaceRules(fontsDetails: FontsDetails, ruleScopes: Map<Atrule, Element>, scopeIds: Map<Element, number>): void {
		const lastRules = new Map<string, Map<string, Atrule>>();
		fontsDetails.fonts.forEach((fontInfo, ruleData) => {
			const scope = ruleScopes.get(ruleData);
			if (scope && !scopeIds.has(scope)) {
				scopeIds.set(scope, scopeIds.size + 1);
			}
			// Keep large source strings out of compound keys without weakening exact-source equality.
			const ruleKey = (scope ? scopeIds.get(scope) : 0) + " " + this.getFontKey(ruleData);
			let sourceRules = lastRules.get(ruleKey);
			if (!sourceRules) {
				sourceRules = new Map();
				lastRules.set(ruleKey, sourceRules);
			}
			// Preserve the old concatenated key's coercion, including an absent src.
			const sourceKey = String(this.getPropertyValue(ruleData, "src"));
			const previousRuleData = sourceRules.get(sourceKey);
			if (previousRuleData) {
				fontsDetails.repeatedFonts.add(previousRuleData);
			}
			sourceRules.set(sourceKey, ruleData);
		});
		fontsDetails.medias.forEach(mediaFontsDetails => this.markRepeatedFontFaceRules(mediaFontsDetails, ruleScopes, scopeIds));
		fontsDetails.supports.forEach(supportsFontsDetails => this.markRepeatedFontFaceRules(supportsFontsDetails, ruleScopes, scopeIds));
		fontsDetails.layers.forEach(layerFontsDetails => this.markRepeatedFontFaceRules(layerFontsDetails, ruleScopes, scopeIds));
	}

	async processFontFaceRules(cssRules: List<CssNode>, sheetIndex: number, fontsDetails: FontsDetails, fonts: Resources["fonts"], fontTests: Map<string, boolean>, stats: FontStats): Promise<void> {
		const removedRules = [];
		let mediaIndex = 0, supportsIndex = 0, layerIndex = 0;
		for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
			const ruleData = cssRule.data;
			if (ruleData.type == "Atrule" && ruleData.name == "media" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const mediaText = cssTree.generate(ruleData.prelude);
				await this.processFontFaceRules(ruleData.block.children, sheetIndex, fontsDetails.medias.get("media-" + sheetIndex + "-" + mediaIndex + "-" + mediaText), fonts, fontTests, stats);
				mediaIndex++;
			} else if (ruleData.type == "Atrule" && ruleData.name == "supports" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const supportsText = cssTree.generate(ruleData.prelude);
				await this.processFontFaceRules(ruleData.block.children, sheetIndex, fontsDetails.supports.get("supports-" + sheetIndex + "-" + supportsIndex + "-" + supportsText), fonts, fontTests, stats);
				supportsIndex++;
			} else if (ruleData.type == "Atrule" && ruleData.name == "layer" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const layerText = cssTree.generate(ruleData.prelude);
				await this.processFontFaceRules(ruleData.block.children, sheetIndex, fontsDetails.layers.get("layer-" + sheetIndex + "-" + layerIndex + "-" + layerText), fonts, fontTests, stats);
				layerIndex++;
			} else if (ruleData.type == "Atrule" && ruleData.name == "font-face") {
				const fontInfo = fontsDetails.fonts.get(ruleData);
				if (fontInfo) {
					if (fontsDetails.repeatedFonts.has(ruleData)) {
						removedRules.push(cssRule);
					} else {
						const keptRule = await this.processFontFaceRule(ruleData, fontInfo, fonts, fontTests, stats);
						if (!keptRule) {
							removedRules.push(cssRule);
						}
					}
				} else {
					removedRules.push(cssRule);
				}
			}
		}
		removedRules.forEach(cssRule => cssRules.remove(cssRule));
	}

	getFontsDetails(doc: Document, cssRules: List<CssNode>, sheetIndex: number, mediaFontsDetails: FontsDetails, sourceLists = new Map<string, string[]>()): void {
		let mediaIndex = 0, supportsIndex = 0, layerIndex = 0;
		cssRules.forEach(ruleData => {
			if (ruleData.type == "Atrule" && ruleData.name == "media" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const mediaText = cssTree.generate(ruleData.prelude);
				const fontsDetails = this.createFontsDetailsInfo();
				mediaFontsDetails.medias.set("media-" + sheetIndex + "-" + mediaIndex + "-" + mediaText, fontsDetails);
				mediaIndex++;
				this.getFontsDetails(doc, ruleData.block.children, sheetIndex, fontsDetails, sourceLists);
			} else if (ruleData.type == "Atrule" && ruleData.name == "supports" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const supportsText = cssTree.generate(ruleData.prelude);
				const fontsDetails = this.createFontsDetailsInfo();
				mediaFontsDetails.supports.set("supports-" + sheetIndex + "-" + supportsIndex + "-" + supportsText, fontsDetails);
				supportsIndex++;
				this.getFontsDetails(doc, ruleData.block.children, sheetIndex, fontsDetails, sourceLists);
			} else if (ruleData.type == "Atrule" && ruleData.name == "layer" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const layerText = cssTree.generate(ruleData.prelude);
				const fontsDetails = this.createFontsDetailsInfo();
				mediaFontsDetails.layers.set("layer-" + sheetIndex + "-" + layerIndex + "-" + layerText, fontsDetails);
				layerIndex++;
				this.getFontsDetails(doc, ruleData.block.children, sheetIndex, fontsDetails, sourceLists);
			} else if (ruleData.type == "Atrule" && ruleData.name == "font-face" && ruleData.block && ruleData.block.children) {
				const src = this.getPropertyValue(ruleData, "src");
				// Reuse the source list for this exact src text; otherwise split its url()/local()
				// entries once, so repeated faces do not reparse the same embedded font payload.
				let fontInfo = sourceLists.get(src);
				if (!fontInfo) {
					fontInfo = [];
					if (src) {
						const fontSources = src.match(REGEXP_URL_FUNCTION);
						if (fontSources) {
							fontSources.forEach(fontSource => {
								const source = fontSource.match(REGEXP_FONT_SRC)[1];
								// Keep the last occurrence of each source, in reverse CSS order,
								// matching the later selector's backwards scan and final reversal.
								if (fontInfo.includes(source)) {
									fontInfo.splice(fontInfo.indexOf(source), 1);
								}
								fontInfo.unshift(source);
							});
						}
					}
					sourceLists.set(src, fontInfo);
				}
				// Selection reverses and edits these lists; rules must not mutate the cached list.
				mediaFontsDetails.fonts.set(ruleData, fontInfo.map(source => ({ src: source })));
			}
		});
	}

	createFontsDetailsInfo(): FontsDetails {
		return {
			fonts: new Map(),
			medias: new Map(),
			supports: new Map(),
			layers: new Map(),
			repeatedFonts: new Set()
		};
	}

	getFontFacesGlyphRanges(stylesheets: Stylesheets, options: CaptureOptions): FontFaceGlyphRanges[] {
		const familiesRanges = new Map<string, { ranges: [number, number][], unknown: boolean }>();
		(options.usedFontsCharacters || []).forEach(([fontFamily, , ranges, unknown]) => {
			let familyRanges = familiesRanges.get(fontFamily);
			if (!familyRanges) {
				familyRanges = { ranges: [], unknown: false };
				familiesRanges.set(fontFamily, familyRanges);
			}
			familyRanges.ranges.push(...(ranges || []));
			familyRanges.unknown = familyRanges.unknown || Boolean(unknown);
		});
		const fontFaces: FontFaceGlyphRanges[] = [];
		stylesheets.forEach(stylesheetInfo => {
			if (stylesheetInfo.stylesheet && stylesheetInfo.stylesheet.children) {
				forEachFontFaceRule(stylesheetInfo.stylesheet.children, ruleData => {
					const fontFamily = normalizeFontFamily(this.getPropertyValue(ruleData, "font-family"));
					const familyRanges = fontFamily && familiesRanges.get(fontFamily);
					fontFaces.push({ urlNodes: getUrlFunctions(ruleData), ranges: familyRanges && !familyRanges.unknown ? familyRanges.ranges : null });
				});
			}
		});
		return fontFaces;
	}

	getFontKey(ruleData: Atrule): string {
		return JSON.stringify([
			normalizeFontFamily(this.getPropertyValue(ruleData, "font-family")),
			getFontWeight(this.getPropertyValue(ruleData, "font-weight") || "400"),
			this.getPropertyValue(ruleData, "font-style") || "normal",
			this.getPropertyValue(ruleData, "unicode-range"),
			getFontStretch(this.getPropertyValue(ruleData, "font-stretch")),
			this.getPropertyValue(ruleData, "font-width"),
			this.getPropertyValue(ruleData, "font-variant") || "normal",
			this.getPropertyValue(ruleData, "font-feature-settings"),
			this.getPropertyValue(ruleData, "font-variation-settings"),
			this.getPropertyValue(ruleData, "ascent-override"),
			this.getPropertyValue(ruleData, "descent-override"),
			this.getPropertyValue(ruleData, "line-gap-override"),
			this.getPropertyValue(ruleData, "size-adjust")
		]);
	}

	getPropertyValue(ruleData: Atrule, propertyName: string): string {
		let value: string;
		if (ruleData.block.children) {
			ruleData.block.children.forEach(node => {
				if (node.type == "Declaration" && node.property == propertyName) {
					try {
						// Reuse the IE-hack check's serialization: src can contain megabytes of font data.
						const generated = cssTree.generate(node.value);
						if (!generated.match(/\\9$/)) {
							value = generated;
						}
					} catch {
						// A broken last declaration still overrides earlier ones, as before.
						value = undefined;
					}
				}
			});
		}
		return value;
	}
}

// The content type of each font of the archive by file name; the inline mode's fonts map holds URL
// lists, which name no file.
function getFontContentTypes(fonts: Resources["fonts"]): Map<string, string> {
	const contentTypes = new Map<string, string>();
	[...fonts.values()].forEach(resource => {
		if (!Array.isArray(resource)) {
			contentTypes.set(resource.name, resource.contentType);
		}
	});
	return contentTypes;
}

// Fills in each source's URL, format and tech from its src text, and its content type from the fonts
// of this capture. A src text is read once per pass and its details are copied into every source
// naming it, so the valid flag a rule's source gets later is its own.
function processFontDetails(fontsDetails: FontsDetails, fontContentTypes: Map<string, string>, sourceDetails = new Map<string, FontSource>()): void {
	fontsDetails.fonts.forEach(fontInfo => {
		fontInfo.forEach(source => {
			const { src } = source;
			if (sourceDetails.has(src)) {
				Object.assign(source, sourceDetails.get(src));
				return;
			}
			const fontFormatMatch = src.match(REGEXP_FONT_FORMAT_VALUE);
			const fontTechMatch = src.match(REGEXP_FONT_TECH_VALUE);
			let fontFormat: string, fontTech: string;
			const fontUrl = getURL(src);
			if (fontFormatMatch && fontFormatMatch[1]) {
				fontFormat = fontFormatMatch[1].replace(REGEXP_SIMPLE_QUOTES_STRING, "$1").replace(REGEXP_DOUBLE_QUOTES_STRING, "$1").toLowerCase();
				const fontFormatSupportsMatch = fontFormat.match(REGEXP_FONT_FORMAT_SUPPORTS);
				if (fontFormatSupportsMatch) {
					fontFormat = fontFormatSupportsMatch[1];
					fontTech = fontFormatSupportsMatch[2];
				}
			}
			if (fontTechMatch && fontTechMatch[1]) {
				fontTech = fontTechMatch[1].toLowerCase();
			}
			if (!fontFormat) {
				const fontFormatMatch = src.match(REGEXP_URL_FUNCTION_WOFF);
				if (fontFormatMatch && fontFormatMatch[1]) {
					fontFormat = fontFormatMatch[1];
				} else {
					const fontFormatMatch = src.match(REGEXP_URL_FUNCTION_WOFF_ALT);
					if (fontFormatMatch && fontFormatMatch[1]) {
						fontFormat = fontFormatMatch[1];
					}
				}
			}
			if (!fontFormat && fontUrl) {
				const fontFormatMatch = fontUrl.match(REGEXP_FONT_FORMAT);
				if (fontFormatMatch && fontFormatMatch[1]) {
					fontFormat = fontFormatMatch[1];
				}
			}
			source.fontUrl = fontUrl;
			source.format = fontFormat;
			source.tech = fontTech;
			source.contentType = fontContentTypes.get(fontUrl);
			sourceDetails.set(src, { ...source });
		});
	});
	fontsDetails.medias.forEach(mediaFontsDetails => processFontDetails(mediaFontsDetails, fontContentTypes, sourceDetails));
	fontsDetails.supports.forEach(supportsFontsDetails => processFontDetails(supportsFontsDetails, fontContentTypes, sourceDetails));
	fontsDetails.layers.forEach(layerFontsDetails => processFontDetails(layerFontsDetails, fontContentTypes, sourceDetails));
}

function getUpdatedResourceContent(resourceURL: string, options: CaptureOptions): string {
	if (options.rootDocument && options.updatedResources[resourceURL]) {
		options.updatedResources[resourceURL].retrieved = true;
		return options.updatedResources[resourceURL].content;
	}
}

function normalizeURL(url: string): string {
	if (!url || url.startsWith(DATA_URI_PREFIX)) {
		return url;
	} else {
		return url.split("#")[0];
	}
}

function matchCharsetEquals(stylesheetContent = "", charset = UTF8_CHARSET): boolean {
	const stylesheetCharset = getCharset(stylesheetContent);
	if (stylesheetCharset) {
		return stylesheetCharset == charset.toLowerCase();
	} else {
		return true;
	}
}

function getCharset(stylesheetContent = ""): string {
	const match = stylesheetContent.match(/^@charset\s+"([^"]*)";/i);
	if (match && match[1]) {
		return match[1].toLowerCase().trim();
	}
}

function removeFontFaceRules(cssRules: List<CssNodeProbe>): void {
	const removedRules = [];
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		const ruleData = cssRule.data;
		if (ruleData.type == "Atrule" && decodeName(ruleData.name) == "font-face") {
			removedRules.push(cssRule);
		} else {
			const children = getNestedChildren(ruleData);
			if (children) {
				removeFontFaceRules(children);
			}
		}
	}
	removedRules.forEach(cssRule => cssRules.remove(cssRule));
}

function getUrlFunctions(declarationList: CssNode): Url[] {
	return cssTree.findAll(declarationList, node => node.type == "Url") as Url[];
}

function forEachFontFaceRule(cssRules: List<CssNode>, callback: (ruleData: Atrule) => void): void {
	cssRules.forEach(ruleData => {
		if (ruleData.type == "Atrule" && ruleData.name == "import" && ruleData.prelude && ruleData.prelude.children && (ruleData.prelude.children.head.data as Url).importedChildren) {
			forEachFontFaceRule((ruleData.prelude.children.head.data as Url).importedChildren, callback);
		} else if (ruleData.type == "Atrule" && decodeName(ruleData.name) == "font-face") {
			if (ruleData.block && ruleData.block.children) {
				callback(ruleData);
			}
		} else if (ruleData.type == "Atrule" && ruleData.block && ruleData.block.children) {
			forEachFontFaceRule(ruleData.block.children, callback);
		}
	});
}

function recoverFontFaceSources(stylesheet: CssNode): void {
	cssTree.walk(stylesheet, {
		visit: "Atrule",
		enter(ruleData: Atrule) {
			if (decodeName(ruleData.name) == "font-face" && ruleData.block && ruleData.block.children) {
				ruleData.block.children.forEach(declaration => {
					if (declaration.type == "Declaration" && declaration.property == "src" && declaration.value && declaration.value.type == "Raw") {
						const sources = splitFontSources(declaration.value.value).map(parseFontSource).filter(Boolean);
						if (sources.length) {
							const children = new cssTree.List<CssNode>();
							sources.forEach((source, index) => {
								if (index) {
									children.push({ type: "Operator", value: "," });
								}
								source.children.forEach(child => children.push(child));
							});
							declaration.value = { type: "Value", children };
						}
					}
				});
			}
		}
	});
}

function splitFontSources(value: string): string[] {
	const { Function, LeftParenthesis, LeftSquareBracket, LeftCurlyBracket, RightParenthesis, RightSquareBracket, RightCurlyBracket, Comma } = cssTree.tokenTypes;
	const sources = [];
	let depth = 0, start = 0;
	cssTree.tokenize(value, (type, tokenStart, tokenEnd) => {
		if (type == Function || type == LeftParenthesis || type == LeftSquareBracket || type == LeftCurlyBracket) {
			depth++;
		} else if (type == RightParenthesis || type == RightSquareBracket || type == RightCurlyBracket) {
			depth = Math.max(0, depth - 1);
		} else if (type == Comma && !depth) {
			sources.push(value.substring(start, tokenStart));
			start = tokenEnd;
		}
	});
	sources.push(value.substring(start));
	return sources;
}

function parseFontSource(source: string): Value | undefined {
	try {
		const value = cssTree.parse(source, { context: "value" });
		if (cssTree.find(value, node => node.type == "Url" || (node.type == "Function" && node.name.toLowerCase() == "local"))) {
			return value;
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

// Whether a @namespace rule names a namespace, as `@namespace x url(…)` and `@namespace "…"` do and
// a bare `@namespace x;`, which the browser drops, does not.
function hasNamespaceName(node: Atrule): boolean {
	return node.prelude != null && node.prelude.type == "AtrulePrelude" && node.prelude.children.some(child => child.type == "Url" || child.type == "String");
}

// Whether the browser accepts a top-level rule, as far as can be told: a style rule whose every
// selector CSS.supports takes (all of them where there is no CSS.supports), or an at-rule it knows.
function isAcceptedRule(node: CssNode): boolean {
	if (node.type == "Rule") {
		const supports = globalThis.CSS && globalThis.CSS.supports;
		return node.prelude.type != "Raw" && (!supports || !node.prelude.children.some(selector => !globalThis.CSS.supports("selector(" + cssTree.generate(selector) + ")")));
	}
	return node.type == "Atrule" && PRELUDE_ENDING_AT_RULE_NAMES.has(decodeName(node.name));
}

// Returns the Value node of a declaration value, its var() fallbacks parsed too, or null when
// css-tree cannot parse it.
function parseValue(text: string): Value | null {
	try {
		return cssTree.parse(text, { context: "value", parseCustomProperty: true });
	} catch {
		return null;
	}
}

function getImportFunctions(declarationList: CssNode): Atrule[] {
	return cssTree.findAll(declarationList, node => node.type == "Atrule" && node.name == "import") as Atrule[];
}

// Returns an @import supports() condition as an @supports prelude, or undefined if absent.
// Bare declarations need parentheses in @supports.
function getImportedSupportsCondition(importNode: Atrule): string {
	const supportsNode = cssTree.find(importNode, node => node.type == "Function" && node.name.toLowerCase() == SUPPORTS_KEYWORD) as FunctionNode;
	if (supportsNode && supportsNode.children && supportsNode.children.head) {
		const conditionNode = supportsNode.children.head.data;
		const condition = cssTree.generate(conditionNode);
		return conditionNode.type == "Declaration" ? "(" + condition + ")" : condition;
	}
}

function closeStylesheetContent(content: string, nested: boolean): string {
	const tokenTypes = cssTree.tokenTypes;
	const blockEnds = new Map<number, string>([
		[tokenTypes.Function, ")"],
		[tokenTypes.LeftParenthesis, ")"],
		[tokenTypes.LeftSquareBracket, "]"],
		[tokenTypes.LeftCurlyBracket, CSS_BLOCK_END]
	]);
	const blockEndTypes = new Map<number, string>([
		[tokenTypes.RightParenthesis, ")"],
		[tokenTypes.RightSquareBracket, "]"],
		[tokenTypes.RightCurlyBracket, CSS_BLOCK_END]
	]);
	const ignoredTokenTypes = new Set([tokenTypes.WhiteSpace, tokenTypes.Comment, tokenTypes.CDO, tokenTypes.CDC]);
	const openBlockEnds: string[] = [];
	const unmatchedBlockEnds: number[] = [];
	let lastTokenType: number, lastTokenStart = 0, openRule = false, openAtRule = false;
	cssTree.tokenize(content, (tokenType, tokenStart) => {
		lastTokenType = tokenType;
		lastTokenStart = tokenStart;
		if (!openBlockEnds.length && !ignoredTokenTypes.has(tokenType)) {
			if (openRule && openAtRule && tokenType == tokenTypes.Semicolon) {
				openRule = false;
			} else if (!openRule) {
				openRule = true;
				openAtRule = tokenType == tokenTypes.AtKeyword;
			}
		}
		if (blockEnds.has(tokenType)) {
			openBlockEnds.push(blockEnds.get(tokenType));
		} else if (blockEndTypes.has(tokenType) && openBlockEnds[openBlockEnds.length - 1] == blockEndTypes.get(tokenType)) {
			openBlockEnds.pop();
			if (!openBlockEnds.length && tokenType == tokenTypes.RightCurlyBracket) {
				openRule = false;
			}
		} else if (!openBlockEnds.length && tokenType == tokenTypes.RightCurlyBracket) {
			unmatchedBlockEnds.push(tokenStart);
		}
	});
	if (nested) {
		unmatchedBlockEnds.forEach(tokenStart => content = content.substring(0, tokenStart) + CSS_UNMATCHED_BLOCK_END + content.substring(tokenStart + 1));
	}
	const lastToken = content.substring(lastTokenStart);
	let tokenEnd = "";
	if (lastTokenType == tokenTypes.Comment) {
		if (lastToken.length < CSS_COMMENT_MIN_LENGTH || !lastToken.endsWith(CSS_COMMENT_END)) {
			tokenEnd = CSS_COMMENT_END;
		}
	} else if (lastTokenType !== undefined) {
		const endsWithEscapeCharacter = isEscapedEnd(content);
		if (endsWithEscapeCharacter) {
			content = content.substring(0, content.length - 1);
		}
		if (lastTokenType == tokenTypes.String) {
			const quote = lastToken[0];
			if (endsWithEscapeCharacter || lastToken.length < 2 || !lastToken.endsWith(quote) || isEscapedEnd(lastToken.substring(0, lastToken.length - 1))) {
				tokenEnd = quote;
			}
		} else if (lastTokenType == tokenTypes.Url || lastTokenType == tokenTypes.BadUrl) {
			if (endsWithEscapeCharacter || !lastToken.endsWith(CSS_URL_END) || isEscapedEnd(lastToken.substring(0, lastToken.length - 1))) {
				tokenEnd = CSS_URL_END;
			}
		}
	}
	let ruleEnd = "";
	if (openRule && openBlockEnds[0] != CSS_BLOCK_END) {
		ruleEnd = openAtRule ? CSS_STATEMENT_END : CSS_EMPTY_BLOCK;
	}
	return content + tokenEnd + openBlockEnds.reverse().join("") + ruleEnd;
}

function isEscapedEnd(content: string): boolean {
	let escapeCharactersCount = 0;
	while (content[content.length - 1 - escapeCharactersCount] == CSS_ESCAPE_CHARACTER) {
		escapeCharactersCount++;
	}
	return escapeCharactersCount % 2 == 1;
}

function findShortcutIcon(shortcutIcons: HTMLLinkElement[]): HTMLLinkElement {
	shortcutIcons = shortcutIcons.filter(linkElement => linkElement.href != util.EMPTY_RESOURCE);
	shortcutIcons.sort((linkElement1, linkElement2) => (parseInt(linkElement2.sizes as unknown as string, 10) || 16) - (parseInt(linkElement1.sizes as unknown as string, 10) || 16));
	return shortcutIcons[0];
}

function getStylesheetReferrer(resourceURL: string, options: CaptureOptions): StylesheetReferrer {
	return (options.stylesheetReferrers && options.stylesheetReferrers.get(normalizeURL(resourceURL))) || {};
}

// The IDL attribute reflects only the known policies, which the DOM declarations type as a string
function getReferrerPolicy(element: Element): ReferrerPolicy {
	if (element.tagName.toUpperCase() == "SOURCE" && element.parentElement && element.parentElement.tagName.toUpperCase() == "PICTURE") {
		element = element.parentElement.querySelector("img");
	}
	if (element && REFERRER_POLICY_ELEMENTS.includes(element.tagName.toUpperCase()) && (element as HTMLImageElement).referrerPolicy) {
		return (element as HTMLImageElement).referrerPolicy as ReferrerPolicy;
	}
}

function isDataURL(url: string): boolean {
	return url && (url.startsWith(DATA_URI_PREFIX) || url.startsWith(BLOB_URI_PREFIX));
}

function getURLHash(url: string): string {
	const hashMatch = url && !isDataURL(url) && url.match(REGEXP_URL_HASH);
	return hashMatch ? hashMatch[0] : "";
}

function insertReferencedElement(doc: Document, resourceElement: Element, element: Element): void {
	const parentElement = resourceElement.parentElement;
	if (element.localName != "symbol") {
		const defsElement = doc.createElementNS(SVG_NAMESPACE, "defs");
		defsElement.appendChild(element);
		element = defsElement;
	}
	parentElement.insertBefore(element, parentElement.firstChild);
}

function getUnusedId(doc: Document, svgDoc: Document): string {
	let index = 0;
	while (doc.getElementById(SVG_ROOT_ID_PREFIX + index) || svgDoc.getElementById(SVG_ROOT_ID_PREFIX + index)) {
		index++;
	}
	return SVG_ROOT_ID_PREFIX + index;
}

function getFragmentElement(svgDoc: Document, hash: string): Element | null {
	const fragmentId = hash.substring(1);
	let element = svgDoc.getElementById(fragmentId);
	if (!element) {
		try {
			element = svgDoc.getElementById(decodeURIComponent(fragmentId));
		} catch {
			// ignored
		}
	}
	return element;
}

function getSVGFragmentContent(svgContent: string, hash: string): string | undefined {
	const svgDoc = util.parseSVGContent(svgContent);
	const rootElement = svgDoc.documentElement && svgDoc.documentElement.localName == "svg" ? svgDoc.documentElement : svgDoc.querySelector("svg");
	const element = rootElement && getFragmentElement(svgDoc, hash);
	if (element) {
		let fragmentElement: Element;
		if (element.localName == "view") {
			const viewBox = parseViewBox(element.getAttribute("viewBox"));
			if (viewBox) {
				const tileElement = Array.from(rootElement.querySelectorAll("svg")).find(svgElement => testViewBoxMatch(svgElement, viewBox));
				if (tileElement) {
					fragmentElement = getStandaloneSVG(tileElement);
				} else {
					fragmentElement = rootElement.cloneNode(true) as Element;
					fragmentElement.setAttribute("viewBox", viewBox.join(" "));
				}
			}
		} else if (element.localName == "symbol") {
			fragmentElement = svgDoc.createElementNS(SVG_NAMESPACE, "svg");
			["viewBox", "preserveAspectRatio"].forEach(attributeName => {
				if (element.hasAttribute(attributeName)) {
					fragmentElement.setAttribute(attributeName, element.getAttribute(attributeName));
				}
			});
			Array.from(rootElement.children).filter(child => child.localName == "defs").forEach(defsElement => fragmentElement.appendChild(defsElement.cloneNode(true)));
			Array.from(element.childNodes).forEach(childNode => fragmentElement.appendChild(childNode.cloneNode(true)));
		} else if (element.localName == "svg" && element != rootElement) {
			fragmentElement = getStandaloneSVG(element);
		}
		if (fragmentElement) {
			if (!fragmentElement.hasAttribute("xmlns")) {
				fragmentElement.setAttributeNS(XMLNS_NAMESPACE, "xmlns", SVG_NAMESPACE);
			}
			return fragmentElement.outerHTML;
		}
	}
}

async function getSVGFragmentDataURI(dataURI: string, hash: string): Promise<string> {
	const base64Index = dataURI.indexOf(";base64,");
	if (base64Index != -1) {
		const bytes = Uint8Array.from(atob(dataURI.substring(base64Index + 8)), character => character.charCodeAt(0));
		const fragmentContent = getSVGFragmentContent(new TextDecoder().decode(bytes), hash);
		if (fragmentContent) {
			return getDataURI(new Blob([fragmentContent], { type: "image/svg+xml" }));
		}
	}
	return dataURI + hash;
}

function getStandaloneSVG(svgElement: Element): Element {
	const standaloneElement = svgElement.cloneNode(true) as Element;
	standaloneElement.removeAttribute("x");
	standaloneElement.removeAttribute("y");
	return standaloneElement;
}

function parseViewBox(value: string): number[] | undefined {
	const viewBox = value ? value.trim().split(/[\s,]+/).map(Number) : [];
	if (viewBox.length == 4 && viewBox.every(number => !Number.isNaN(number))) {
		return viewBox;
	}
}

function testViewBoxMatch(svgElement: Element, viewBox: number[]): boolean {
	const [x, y, width, height] = ["x", "y", "width", "height"].map(attributeName => Number(svgElement.getAttribute(attributeName) || (attributeName == "x" || attributeName == "y" ? 0 : NaN)));
	return x == viewBox[0] && y == viewBox[1] && width == viewBox[2] && height == viewBox[3];
}

function replaceOriginalURLs(stylesheetContent: string): string {
	return stylesheetContent.replace(/url\(-sf-url-original\\\(\\"(.*?)\\"\\\)\\ /g, "/* original URL: $1 */url(");
}

function testIgnoredPath(resourceURL: string): boolean {
	return resourceURL && (resourceURL.startsWith(DATA_URI_PREFIX) || resourceURL == ABOUT_BLANK_URI);
}

function getLinkedImageURL(resourceElement: Element, resourceURL: string, baseURI: string, options: CaptureOptions): string {
	if (options.blockImages && options.linkBlockedImages && !UNLINKED_IMAGE_TAG_NAMES.includes(resourceElement.tagName.toUpperCase()) && testValidPath(resourceURL) && !testIgnoredPath(resourceURL)) {
		let linkedImageURL;
		try {
			linkedImageURL = util.resolveURL(resourceURL, baseURI);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (isLinkedImageURL(linkedImageURL, options)) {
			return linkedImageURL;
		}
	}
}

function isLinkedImageURL(resourceURL: string, options: CaptureOptions): boolean {
	return Boolean(options.blockImages && options.linkBlockedImages && resourceURL && resourceURL.match(HTTP_URI_PREFIX) && testValidURL(resourceURL));
}

function getLinkedImagesCSPSources(options: CaptureOptions): string {
	return options.blockImages && options.linkBlockedImages ? LINKED_IMAGES_CSP_SOURCES : "";
}

function testValidPath(resourceURL: string): boolean {
	return resourceURL && !resourceURL.match(EMPTY_URL);
}

function testValidURL(resourceURL: string): boolean | RegExpMatchArray {
	return testValidPath(resourceURL) && (resourceURL.match(HTTP_URI_PREFIX) || resourceURL.match(FILE_URI_PREFIX) || resourceURL.match(EXTENSION_URI_PREFIX) || resourceURL.startsWith(BLOB_URI_PREFIX)) && resourceURL.match(NOT_EMPTY_URL);
}

function isLinkElement(element: Element): element is HTMLLinkElement {
	return element.tagName.toUpperCase() == "LINK";
}

function getURL(urlFunction: string): string {
	urlFunction = urlFunction.replace(/url\(-sf-url-original\\\(\\"(.*?)\\"\\\)\\ /g, "");
	const urlMatch = urlFunction.match(REGEXP_URL_SIMPLE_QUOTES_FN) ||
		urlFunction.match(REGEXP_URL_DOUBLE_QUOTES_FN) ||
		urlFunction.match(REGEXP_URL_NO_QUOTES_FN);
	return urlMatch && urlMatch[1];
}

async function resizeImage(doc: Document, dataURI: string, { imageReductionFactor, imageQuality }: { imageReductionFactor?: number; imageQuality?: number | string }, element?: Element): Promise<string> {
	if (dataURI) {
		const contentType = dataURI.substring(5, dataURI.indexOf(";"));
		if ((contentType == JPEG_CONTENT_TYPE ||
			contentType == PNG_CONTENT_TYPE ||
			contentType == WEBP_CONTENT_TYPE) && !isAnimatedImage(dataURI, contentType)) {
			try {
				const image = new Image();
				image.src = dataURI;
				await new Promise((resolve, reject) => {
					image.onload = resolve;
					image.onerror = reject;
				});
				const width = image.naturalWidth / imageReductionFactor;
				const height = image.naturalHeight / imageReductionFactor;
				const quality = imageQuality === undefined ? DEFAULT_IMAGE_QUALITY : Number(imageQuality);
				let blob;
				try {
					const canvas = new OffscreenCanvas(width, height);
					const context = canvas.getContext("2d");
					context.drawImage(image, 0, 0, width, height);
					blob = await canvas.convertToBlob({ type: contentType, quality });
				} catch {
					const canvas = doc.createElement("canvas");
					canvas.width = width;
					canvas.height = height;
					const context = canvas.getContext("2d");
					context.drawImage(image, 0, 0, width, height);
					blob = await new Promise((resolve, reject) => canvas.toBlob(blob => {
						if (blob) {
							resolve(blob);
						} else {
							reject(new Error("Canvas toBlob failed"));
						}
					}, contentType, quality));
				}
				if (blob.type == contentType) {
					const resizedDataURI = await toDataURI(blob, contentType);
					if (resizedDataURI.length < dataURI.length) {
						dataURI = resizedDataURI;
						if (element && isUnsizedSVGImage(element)) {
							element.setAttribute("width", image.naturalWidth as unknown as string);
							element.setAttribute("height", image.naturalHeight as unknown as string);
						}
					}
				}
			} catch {
				// ignored
			}
		}
	}
	return dataURI;
}

function isAnimatedImage(dataURI: string, contentType: string): boolean {
	const dataIndex = dataURI.indexOf(BASE64_DATA_URI_MARKER);
	if (dataIndex == -1) {
		return false;
	}
	const dataOffset = dataIndex + BASE64_DATA_URI_MARKER.length;
	try {
		if (contentType == PNG_CONTENT_TYPE) {
			return isAnimatedPNG(atob(dataURI.substring(dataOffset)));
		} else if (contentType == WEBP_CONTENT_TYPE) {
			return isAnimatedWebP(atob(dataURI.substring(dataOffset, dataOffset + WEBP_HEADER_BASE64_LENGTH)));
		}
	} catch {
		// ignored
	}
	return false;
}

function isAnimatedPNG(data: string): boolean {
	let offset = PNG_SIGNATURE_LENGTH;
	while (offset + PNG_CHUNK_HEADER_LENGTH <= data.length) {
		const chunkLength = (data.charCodeAt(offset) * 0x1000000) + (data.charCodeAt(offset + 1) << 16) + (data.charCodeAt(offset + 2) << 8) + data.charCodeAt(offset + 3);
		const chunkType = data.substring(offset + 4, offset + PNG_CHUNK_HEADER_LENGTH);
		if (chunkType == PNG_ANIMATION_CHUNK_TYPE) {
			return true;
		} else if (chunkType == PNG_IMAGE_DATA_CHUNK_TYPE) {
			return false;
		}
		offset += PNG_CHUNK_HEADER_LENGTH + chunkLength + PNG_CHUNK_CRC_LENGTH;
	}
	return false;
}

function isAnimatedWebP(data: string): boolean {
	return data.substring(WEBP_FIRST_CHUNK_OFFSET, WEBP_FIRST_CHUNK_OFFSET + WEBP_EXTENDED_CHUNK_TYPE.length) == WEBP_EXTENDED_CHUNK_TYPE &&
		Boolean(data.charCodeAt(WEBP_FLAGS_OFFSET) & WEBP_ANIMATION_FLAG);
}

function isUnsizedSVGImage(element: Element): boolean {
	return element.namespaceURI == SVG_NAMESPACE &&
		element.localName == "image" &&
		isAutoSize(element.getAttribute("width")) &&
		isAutoSize(element.getAttribute("height"));
}

function isAutoSize(value: string): boolean {
	return value == null || value.trim().toLowerCase() == "auto";
}

function toDataURI(content: BlobPart, contentType?: string, charset?: string): Promise<string> {
	const blob = content instanceof Blob ? content : new Blob([content], { type: (contentType || "") + (charset ? ";charset=" + charset : "") });
	return getDataURI(blob);
}

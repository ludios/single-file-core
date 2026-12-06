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

import * as cssTree from "./../../vendor/css-tree.js";
import { serialize as serializeSrcset } from "./../../vendor/html-srcset-parser.js";
import * as fontGlyphsMinifier from "./../../modules/font-glyphs-minifier.ts";

const JSON = globalThis.JSON;
const atob = globalThis.atob;
const FontFace = globalThis.FontFace;
const Set = globalThis.Set;
const setTimeout = globalThis.setTimeout;
const clearTimeout = globalThis.clearTimeout;
const Image = globalThis.Image;

const ABOUT_BLANK_URI = "about:blank";
const DATA_URI_PREFIX = "data:";
const DEFAULT_FONT_WEIGHT = 400;
const FONT_KEY_FAMILY_INDEX = 0;
const FONT_KEY_WEIGHT_INDEX = 1;
const FONT_KEY_STYLE_INDEX = 2;
const FONT_KEY_STRETCH_INDEX = 4;
const NESTED_AT_RULE_NAMES = ["media", "supports", "layer", "container"];
const PREFIX_DATA_URI_IMAGE_SVG = "data:image/svg+xml";
const PREFIXES_FORBIDDEN_DATA_URI = ["data:text/"];
const SCRIPT_TAG_FOUND = /<script/gi;
const NOSCRIPT_TAG_FOUND = /<noscript/gi;
const CANVAS_TAG_FOUND = /<canvas/gi;
const REGEXP_BASE64_DATA_URI = /^(.* )?data:([^;,]*);base64,(.*)$/;
const EMPTY_URL_SOURCE = /^url\(["']?data:[^,]*,?["']?\)/;
const LOCAL_SOURCE = "local(";
const FONT_MAX_LOAD_DELAY = 5000;
const DUPLICATE_STYLESHEET_ATTRIBUTE_NAME = "data-sf-duplicate-stylesheet-ref";
const LAYER_KEYWORD = "layer";
const NAMESPACE_KEYWORD = "namespace";
const STATEMENT_KEYWORDS = ["charset", "import", LAYER_KEYWORD];
const ID_ATTRIBUTE_NAME = "id";
const LINK_FETCH_ATTRIBUTE_NAMES = ["rel", "href", "type", "media", "as", "crossorigin", "integrity",
	"referrerpolicy", "hreflang", "sizes", "imagesrcset", "imagesizes", "fetchpriority"];

let util: Util;

import {
	getProcessorHelperCommonClass,
	getUpdatedResourceContent,
	getImportedSupportsCondition,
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
	getReferrerPolicy,
	getStylesheetReferrer,
	resizeImage,
	toDataURI,
	isLinkElement,
	getURLHash,
	getSVGFragmentDataURI
} from "./processor-helper-common.ts";
import type { FontSource, FontStats } from "./processor-helper-common.ts";
import { getFontWeight } from "./../helper.ts";
import type { SrcsetCandidate } from "./../../vendor/html-srcset-parser.js";
import type { AdditionalPageData, CaptureOptions, InlineFonts, PageData, Resources, StylesheetInfo, StylesheetReferrer, Stylesheets, UsedFont } from "./../types.ts";
import type { Util } from "./../util.ts";
import type { BatchRequest } from "./../index.ts";

export {
	getProcessorHelperClass,
	cssTree
};

// An @font-face rule with its list position, enclosing conditions, and shadow scope.
type FontFaceInfo = { ruleData: cssTree.Atrule; cssRule: cssTree.ListItem<cssTree.CssNode>; cssRules: cssTree.List<cssTree.CssNode>; scope: string };
// Faces of a family that differ only in weight, with the range each declares.
type FontFaceGroup = { fontFace: FontFaceInfo; range: [number, number] }[];
type FontFamilyInfo = { name: string; groups: Map<string, FontFaceGroup>; mergeable: boolean };
type InlineResources = Resources<InlineFonts>;
// A run of rules of one sheet, the importing sheet or one it imports, with the namespace rules of that
// sheet and the conditions of the imports leading to it.
type StylesheetPart = { namespaces: string[]; wrappers: cssTree.Atrule[]; rules: cssTree.CssNode[] };

function getProcessorHelperClass(utilInstance: Util) {
	util = utilInstance;
	const ProcessorHelperCommon = getProcessorHelperCommonClass(util, cssTree);

	return class ProcessorHelper extends ProcessorHelperCommon {
		async resolveStylesheets(element: HTMLStyleElement | HTMLLinkElement, stylesheetInfo: StylesheetInfo, stylesheets: Stylesheets, baseURI: string, options: CaptureOptions, workStyleElement: HTMLStyleElement): Promise<void> {
			if (isLinkElement(element) && element.charset) {
				options.charset = element.charset;
			}
			await this.resolveStylesheetElement(element, stylesheetInfo, stylesheets, baseURI, options, workStyleElement);
		}

		async resolveStylesheetElement(element: HTMLStyleElement | HTMLLinkElement, stylesheetInfo: StylesheetInfo, stylesheets: Stylesheets, baseURI: string, options: CaptureOptions, workStyleElement: HTMLStyleElement): Promise<void> {
			let stylesheet: cssTree.StyleSheet;
			stylesheets.set(element, stylesheetInfo);
			if (!options.inlineStylesheetsRefs.has(element)) {
				if (!options.blockStylesheets || (options.keepPrintStyleSheets && stylesheetInfo.mediaText == "print")) {
					let importFound: boolean;
					if (isLinkElement(element)) {
						({ stylesheet, importFound } = await this.resolveLinkStylesheetURLs(element, element.href, baseURI, options, workStyleElement));
					} else {
						stylesheet = this.parseStylesheet(element.textContent);
						importFound = await this.resolveImportURLs(stylesheet, baseURI, options, workStyleElement);
					}
					if (importFound) {
						const flattenedStylesheets = flattenImportedStylesheets(stylesheet).map(content => this.parseStylesheet(content));
						stylesheet = flattenedStylesheets.pop();
						this.insertPrecedingStylesheets(element, stylesheetInfo, flattenedStylesheets, stylesheets, options);
					}
				}
				if (stylesheet && stylesheet.children) {
					this.replacePseudoClassDefined(stylesheet);
					options.inlineStylesheets.forEach(({ content, styleElement }, index) => {
						if (content === element.textContent) {
							options.inlineStylesheets.set(index, {
								styleElement,
								content: this.generateStylesheetContent(stylesheet, options)
							});
						}
					});
					stylesheetInfo.stylesheet = stylesheet;
				} else {
					stylesheets.delete(element);
				}
			}
		}

		insertPrecedingStylesheets(element: HTMLStyleElement | HTMLLinkElement, stylesheetInfo: StylesheetInfo, precedingStylesheets: cssTree.StyleSheet[], stylesheets: Stylesheets, options: CaptureOptions): void {
			if (precedingStylesheets.length) {
				const duplicateElements: Element[] = [];
				options.inlineStylesheets.forEach(({ styleElement }, index) => {
					if (styleElement === element) {
						options.inlineStylesheetsRefs.forEach((refIndex, refElement) => {
							if (refIndex === index) {
								duplicateElements.push(refElement);
							}
						});
					}
				});
				precedingStylesheets.forEach(stylesheet => {
					this.replacePseudoClassDefined(stylesheet);
					const styleElement = insertPrecedingStyleElement(element);
					stylesheets.set(styleElement, Object.assign({}, stylesheetInfo, { stylesheet }));
					if (duplicateElements.length) {
						const index = options.inlineStylesheets.size;
						options.inlineStylesheets.set(index, { styleElement, content: this.generateStylesheetContent(stylesheet, options) });
						duplicateElements.forEach(duplicateElement => {
							const duplicateStyleElement = insertPrecedingStyleElement(duplicateElement);
							stylesheets.set(duplicateStyleElement, Object.assign({}, stylesheets.get(duplicateElement)));
							options.inlineStylesheetsRefs.set(duplicateStyleElement, index);
						});
					}
				});
			}
		}

		replaceStylesheets(doc: Document, stylesheets: Stylesheets, options: CaptureOptions): void {
			const styleElements = Array.from(doc.querySelectorAll("style")).filter(element => util.isCSSStyleElement(element));
			styleElements.forEach(element => {
				const stylesheetInfo = stylesheets.get(element);
				if (stylesheetInfo && !options.inlineStylesheetsRefs.has(element)) {
					element.textContent = this.generateStylesheetContent(stylesheetInfo.stylesheet, options);
					options.inlineStylesheets.forEach(({ styleElement }, index) => {
						if (styleElement === element) {
							options.inlineStylesheets.set(index, {
								styleElement,
								content: element.textContent
							});
						}
					});
				}
			});
			const originIndexes = new Map<HTMLStyleElement, number>();
			if (options.groupDuplicateStylesheets) {
				new Set(options.inlineStylesheetsRefs.values()).forEach(stylesheetRefIndex => originIndexes.set(options.inlineStylesheets.get(stylesheetRefIndex).styleElement, stylesheetRefIndex));
			}
			styleElements.forEach(element => {
				const stylesheetInfo = stylesheets.get(element);
				if (stylesheetInfo) {
					stylesheets.delete(element);
					const stylesheetRefIndex = options.inlineStylesheetsRefs.has(element) ? options.inlineStylesheetsRefs.get(element) : originIndexes.get(element);
					if (stylesheetRefIndex !== undefined) {
						if (options.groupDuplicateStylesheets) {
							if (!doc.querySelector("style[" + DUPLICATE_STYLESHEET_ATTRIBUTE_NAME + "=\"" + stylesheetRefIndex + "\"]")) {
								const styleElement = doc.createElement("style");
								styleElement.textContent = options.inlineStylesheets.get(stylesheetRefIndex).content;
								styleElement.setAttribute("media", "not all");
								styleElement.setAttribute(DUPLICATE_STYLESHEET_ATTRIBUTE_NAME, String(stylesheetRefIndex));
								doc.head.appendChild(styleElement);
							}
							element.textContent = "/* */";
							element.setAttribute("onload", "this.textContent=document.querySelector('style[" + DUPLICATE_STYLESHEET_ATTRIBUTE_NAME + "=\"" + stylesheetRefIndex + "\"]')?.textContent;this.removeAttribute('onload')");
						} else {
							element.textContent = options.inlineStylesheets.get(stylesheetRefIndex).content;
						}
					}
					if (stylesheetInfo.mediaText) {
						element.media = stylesheetInfo.mediaText;
					}
				} else {
					element.remove();
				}
			});
			if (options.groupDuplicateStylesheets && doc.querySelector("style[" + DUPLICATE_STYLESHEET_ATTRIBUTE_NAME + "]")) {
				const scriptElement = doc.createElement("script");
				scriptElement.textContent = "document.currentScript.remove();addEventListener(\"load\",()=>document.querySelectorAll(\"style[" + DUPLICATE_STYLESHEET_ATTRIBUTE_NAME + "]\").forEach(e=>e.remove()))";
				doc.body.appendChild(scriptElement);
			}
			// a disabled link stays as it is, which the browser does not load
			doc.querySelectorAll("link[rel*=stylesheet]:not([disabled])").forEach(linkElement => {
				const stylesheetInfo = stylesheets.get(linkElement);
				if (stylesheetInfo) {
					stylesheets.delete(linkElement);
					const styleElement = doc.createElement("style");
					Array.from(linkElement.attributes).forEach(({ name, value }) => {
						if (!LINK_FETCH_ATTRIBUTE_NAMES.includes(name.toLowerCase())) {
							styleElement.setAttribute(name, value);
						}
					});
					if (stylesheetInfo.mediaText) {
						styleElement.media = stylesheetInfo.mediaText;
					}
					styleElement.textContent = this.generateStylesheetContent(stylesheetInfo.stylesheet, options);
					linkElement.parentElement.replaceChild(styleElement, linkElement);
				} else {
					linkElement.remove();
				}
			});
		}

		// wrapped: the stylesheet goes into the block of a conditional import, maybe an ancestor's
		async resolveImportURLs(stylesheet: cssTree.StyleSheet, baseURI: string, options: CaptureOptions, workStylesheet: HTMLStyleElement, importedStyleSheets: Set<string> = new Set(), stylesheetReferrer?: StylesheetReferrer, wrapped = false): Promise<boolean> {
			let importFound: boolean;
			this.removeIgnoredPreludeRules(stylesheet);
			this.resolveStylesheetURLs(stylesheet, baseURI, workStylesheet, stylesheetReferrer, options.stylesheetReferrers);
			const imports = getImportFunctions(stylesheet);
			await Promise.all(imports.map(async node => {
				const urlNode = (cssTree.find(node, node => node.type == "Url") || cssTree.find(node, node => node.type == "String")) as cssTree.Url | cssTree.StringNode;
				if (urlNode) {
					let resourceURL = normalizeURL(urlNode.value);
					if (!testIgnoredPath(resourceURL) && testValidPath(resourceURL)) {
						urlNode.value = util.EMPTY_RESOURCE;
						try {
							resourceURL = util.resolveURL(resourceURL, baseURI);
							// eslint-disable-next-line no-unused-vars
						} catch (error) {
							// ignored
						}
						if (testValidURL(resourceURL) && !importedStyleSheets.has(resourceURL)) {
							const content = await this.getStylesheetContent(resourceURL, options, stylesheetReferrer);
							resourceURL = content.resourceURL;
							content.data = getUpdatedResourceContent(resourceURL, options) || content.data;
							if (content.data && content.data.match(/^<!doctype /i)) {
								content.data = "";
							}
							const importedLayerName = getImportedLayerName(node);
							const mediaQueryListNode = cssTree.find(node, node => node.type == "MediaQueryList");
							const importedSupportsCondition = getImportedSupportsCondition(node);
							const nested = wrapped || Boolean(importedLayerName !== null || mediaQueryListNode || importedSupportsCondition);
							// closed as the file was written, before css-tree closes its blocks and keeps the rest raw
							content.data = closeStylesheetContent(content.data || "", nested);
							// the sheet's own imports are resolved before its conditions wrap it and put them in a block
							let importedStylesheet = this.parseStylesheet(content.data);
							const ancestorStyleSheets = new Set(importedStyleSheets);
							ancestorStyleSheets.add(resourceURL);
							await this.resolveImportURLs(importedStylesheet, resourceURL, options, workStylesheet, ancestorStyleSheets, { stylesheetURL: resourceURL, stylesheetReferrerPolicy: content.referrerPolicy }, nested);
							const mediaQuery = mediaQueryListNode ? cssTree.generate(mediaQueryListNode) : "";
							const importWrapperCount = Number(importedLayerName !== null) + Number(Boolean(mediaQuery)) + Number(Boolean(importedSupportsCondition));
							const wrapImport = (stylesheetContent: string): string => {
								if (importedLayerName !== null) {
									stylesheetContent = this.wrapLayer(stylesheetContent, importedLayerName);
								}
								stylesheetContent = this.wrapMediaQuery(stylesheetContent, mediaQuery);
								if (importedSupportsCondition) {
									stylesheetContent = "@supports " + importedSupportsCondition + " { " + stylesheetContent + " }";
								}
								return stylesheetContent;
							};
							if (importWrapperCount) {
								// the conditions are parsed around an empty block, which then takes the rules of the
								// sheet, so that the sheets it imports stay StyleSheet nodes for flattenImportedStylesheets
								const wrapperStylesheet = this.parseStylesheet(wrapImport(""));
								wrapperStylesheet.importWrapperCount = importWrapperCount;
								const wrappedStylesheet = getImportedStylesheet(wrapperStylesheet);
								if (wrappedStylesheet) {
									wrappedStylesheet.wrappers[wrappedStylesheet.wrappers.length - 1].block.children = importedStylesheet.children;
									importedStylesheet = wrapperStylesheet;
								} else {
									// a condition css-tree does not read as one block, as supports(a;b), wraps the
									// rules as text, where flattenImportedStylesheets sees no sheet of their own
									importedStylesheet = this.parseStylesheet(wrapImport(cssTree.generate(importedStylesheet)));
								}
							}
							for (let keyName of Object.keys(importedStylesheet)) {
								node[keyName] = importedStylesheet[keyName];
							}
							importFound = true;
						}
					}
				}
			}));
			return importFound;
		}

		async resolveLinkStylesheetURLs(element: HTMLLinkElement, resourceURL: string, baseURI: string, options: CaptureOptions, workStylesheet: HTMLStyleElement): Promise<{ stylesheet?: cssTree.StyleSheet, importFound?: boolean }> {
			resourceURL = normalizeURL(resourceURL);
			if (resourceURL && resourceURL != baseURI && resourceURL != ABOUT_BLANK_URI) {
				const content = await util.getContent(resourceURL, {
					inline: true,
					maxResourceSize: options.maxResourceSize,
					maxResourceSizeEnabled: options.maxResourceSizeEnabled,
					charset: options.charset,
					frameId: options.frameId,
					resourceReferrer: options.resourceReferrer,
					referrerPolicy: getReferrerPolicy(element),
					validateTextContentType: true,
					baseURI: baseURI,
					blockMixedContent: options.blockMixedContent,
					expectedType: "stylesheet",
					acceptHeaders: options.acceptHeaders,
					networkTimeout: options.networkTimeout,
					manifestEntries: options.manifestEntries,
					resourceCounts: options.resourceCounts
				});
				if (content.failed) {
					const liveContent = this.getLiveStylesheetContent(element, options);
					if (liveContent) {
						content.data = liveContent;
					}
				}
				if (!(matchCharsetEquals(content.data, content.charset) || matchCharsetEquals(content.data, options.charset))) {
					options = Object.assign({}, options, { charset: getCharset(content.data) });
					return this.resolveLinkStylesheetURLs(element, resourceURL, baseURI, options, workStylesheet);
				}
				resourceURL = content.resourceURL;
				content.data = getUpdatedResourceContent(content.resourceURL, options) || content.data;
				if (content.data && content.data.match(/^<!doctype /i)) {
					content.data = "";
				}
				const stylesheet = this.parseStylesheet(content.data);
				const importFound = await this.resolveImportURLs(stylesheet, resourceURL, options, workStylesheet, undefined, { stylesheetURL: resourceURL, stylesheetReferrerPolicy: content.referrerPolicy });
				return { stylesheet, importFound };
			}
			return {};
		}

		processFrame(frameElement: Element, pageData: PageData, options: CaptureOptions): void {
			let sandbox = "allow-popups allow-top-navigation-by-user-activation";
			if (pageData.content.match(NOSCRIPT_TAG_FOUND) || pageData.content.match(CANVAS_TAG_FOUND) || pageData.content.match(SCRIPT_TAG_FOUND) || options.saveRawPage) {
				sandbox += " allow-scripts allow-modals allow-downloads allow-pointer-lock";
			}
			frameElement.setAttribute("sandbox", sandbox);
			if (frameElement.tagName.toUpperCase() == "OBJECT") {
				frameElement.setAttribute("data", "data:text/html," + pageData.content);
			} else {
				if (frameElement.tagName.toUpperCase() == "FRAME") {
					frameElement.setAttribute("src", "data:text/html," + pageData.content.replace(/%/g, "%25").replace(/#/g, "%23"));
				} else {
					frameElement.setAttribute("srcdoc", pageData.content);
				}
			}
		}

		async processFont(resourceURL: string, urlNode: cssTree.Url, originalResourceURL: string, baseURI: string, options: CaptureOptions, resources: InlineResources, batchRequest: BatchRequest<string>): Promise<void> {
			let { content } = await batchRequest.addURL(resourceURL, {
				asBinary: true,
				expectedType: "font",
				baseURI,
				blockMixedContent: options.blockMixedContent,
				...getStylesheetReferrer(resourceURL, options)
			});
			let resourceURLs = resources.fonts.get(urlNode);
			if (!resourceURLs) {
				resourceURLs = [];
				resources.fonts.set(urlNode, resourceURLs);
			}
			resourceURLs.push(resourceURL);
			if (!isDataURL(resourceURL) && options.saveOriginalURLs) {
				urlNode.value = "-sf-url-original(" + JSON.stringify(originalResourceURL) + ") " + content;
			} else {
				urlNode.value = content;
			}
		}

		async processStyle(ruleData: cssTree.CssNode, options: CaptureOptions, resources: InlineResources, batchRequest: BatchRequest<string>): Promise<void> {
			const urls = getUrlFunctions(ruleData);
			await Promise.all(urls.map(async urlNode => {
				const originalResourceURL = urlNode.value;
				if (!options.blockImages) {
					const resourceURL = normalizeURL(originalResourceURL);
					if (!testIgnoredPath(resourceURL) && testValidURL(resourceURL)) {
						let { content } = await batchRequest.addURL(resourceURL, { asBinary: true, expectedType: "image", ...getStylesheetReferrer(resourceURL, options) });
						if (!originalResourceURL.startsWith("#")) {
							const hash = getURLHash(originalResourceURL);
							const svgFragment = Boolean(hash) && content.startsWith(PREFIX_DATA_URI_IMAGE_SVG);
							if (svgFragment) {
								content = await getSVGFragmentDataURI(content, hash);
							}
							if (!isDataURL(resourceURL) && options.saveOriginalURLs) {
								urlNode.value = "-sf-url-original(" + JSON.stringify(originalResourceURL) + ") " + content;
							} else {
								urlNode.value = content;
							}
						}
					}
				} else if (!isLinkedImageURL(normalizeURL(originalResourceURL), options)) {
					urlNode.value = util.EMPTY_RESOURCE;
				}
			}));
		}

		async processAttribute(doc: Document, resourceElements: Iterable<Element>, attributeName: string, baseURI: string, options: CaptureOptions, expectedType: string, resources: InlineResources, removeElementIfMissing: boolean, batchRequest: BatchRequest<string>): Promise<void> {
			await Promise.all(Array.from(resourceElements).map(async (resourceElement: HTMLElement | SVGElement) => {
				let resourceURL = resourceElement.getAttribute(attributeName);
				if (resourceURL) {
					const hash = getURLHash(resourceURL);
					resourceURL = normalizeURL(resourceURL);
					let originURL = resourceElement.dataset.singleFileOriginURL;
					if (options.saveOriginalURLs && !isDataURL(resourceURL)) {
						resourceElement.setAttribute("data-sf-original-" + attributeName, resourceURL);
					}
					delete resourceElement.dataset.singleFileOriginURL;
					if (!expectedType || !options["block" + expectedType.charAt(0).toUpperCase() + expectedType.substring(1) + "s"]) {
						if (!testIgnoredPath(resourceURL)) {
							this.setAttributeEmpty(resourceElement, attributeName, expectedType);
							if (testValidPath(resourceURL)) {
								try {
									resourceURL = util.resolveURL(resourceURL, baseURI);
									// eslint-disable-next-line no-unused-vars
								} catch (error) {
									// ignored
								}
								if (testValidURL(resourceURL)) {
									const declaredContentType = ["OBJECT", "EMBED"].includes(resourceElement.tagName.toUpperCase()) ? resourceElement.getAttribute("type") : "";
									let { content } = await batchRequest.addURL(
										resourceURL,
										{ asBinary: true, expectedType, contentType: declaredContentType, referrerPolicy: getReferrerPolicy(resourceElement) });
									if (originURL && this.testEmptyResource(content)) {
										try {
											originURL = util.resolveURL(originURL, baseURI);
											// eslint-disable-next-line no-unused-vars
										} catch (error) {
											// ignored
										}
										if (originURL != resourceURL) {
											try {
												resourceURL = originURL;
												content = (await util.getContent(resourceURL, {
													asBinary: true,
													inline: true,
													expectedType,
													contentType: declaredContentType,
													maxResourceSize: options.maxResourceSize,
													maxResourceSizeEnabled: options.maxResourceSizeEnabled,
													frameId: options.windowId,
													resourceReferrer: options.resourceReferrer,
													referrerPolicy: getReferrerPolicy(resourceElement),
													acceptHeaders: options.acceptHeaders,
													networkTimeout: options.networkTimeout,
													manifestEntries: options.manifestEntries,
													resourceCounts: options.resourceCounts
												})).data;
												// eslint-disable-next-line no-unused-vars
											} catch (error) {
												// ignored
											}
										}
									}
									if (options.imageReductionFactor > 1 && expectedType == "image" && attributeName != "background") {
										content = await resizeImage(doc, content, options, resourceElement);
									}
									if (removeElementIfMissing && this.testEmptyResource(content)) {
										resourceElement.remove();
									} else if (!this.testEmptyResource(content)) {
										let forbiddenPrefixFound: number | boolean = PREFIXES_FORBIDDEN_DATA_URI.filter(prefixDataURI => content.startsWith(prefixDataURI)).length;
										if (expectedType == "image") {
											if (forbiddenPrefixFound && Image) {
												forbiddenPrefixFound = await new Promise((resolve) => {
													const image = new Image();
													const timeoutId = setTimeout(() => resolve(true), 100);
													image.src = content;
													image.onload = () => cleanupAndResolve();
													image.onerror = () => cleanupAndResolve(true);

													function cleanupAndResolve(value?: boolean): void {
														clearTimeout(timeoutId);
														resolve(value);
													}
												});
											}
											if (!forbiddenPrefixFound) {
												const isSVG = content.startsWith(PREFIX_DATA_URI_IMAGE_SVG);
												if (isSVG && hash) {
													content = await getSVGFragmentDataURI(content, hash);
												}
												resourceElement.setAttribute(attributeName, content);
											}
										} else {
											resourceElement.setAttribute(attributeName, content);
										}
									}
								}
							}
						}
					} else {
						const linkedImageURL = expectedType == "image" && getLinkedImageURL(resourceElement, resourceURL, baseURI, options);
						if (linkedImageURL) {
							resourceElement.setAttribute(attributeName, linkedImageURL + hash);
						} else {
							this.setAttributeEmpty(resourceElement, attributeName, expectedType);
						}
					}
				}
			}));
		}

		async processImageSrcset(resourceURL: string, srcsetValue: SrcsetCandidate, options: CaptureOptions, resources: InlineResources, batchRequest: BatchRequest<string>, resourceElement: Element): Promise<string> {
			let { content } = await batchRequest.addURL(resourceURL, { asBinary: true, expectedType: "image", referrerPolicy: getReferrerPolicy(resourceElement) });
			const forbiddenPrefixFound = PREFIXES_FORBIDDEN_DATA_URI.filter(prefixDataURI => content.startsWith(prefixDataURI)).length;
			if (forbiddenPrefixFound || this.testEmptyResource(content)) {
				return "";
			}
			if (options.imageReductionFactor > 1) {
				content = await resizeImage(resourceElement.ownerDocument, content, options, resourceElement);
			}
			return serializeSrcset([Object.assign({}, srcsetValue, { url: content })]);
		}

		testEmptyResource(resource: string): boolean {
			return resource == util.EMPTY_RESOURCE;
		}

		generateStylesheetContent(stylesheet: cssTree.CssNode, options: CaptureOptions): string {
			let stylesheetContent = cssTree.generate(stylesheet);
			if (options.saveOriginalURLs) {
				stylesheetContent = replaceOriginalURLs(stylesheetContent);
			}
			return stylesheetContent;
		}

		wrapMediaQuery(stylesheetContent: string, mediaQuery: string): string {
			if (mediaQuery) {
				return "@media " + mediaQuery + "{ " + stylesheetContent + " }";
			} else {
				return stylesheetContent;
			}
		}

		wrapLayer(stylesheetContent: string, layerName: string): string {
			return "@layer " + (layerName ? layerName + " " : "") + "{ " + stylesheetContent + " }";
		}

		getAdditionalPageData(): AdditionalPageData {
			return {};
		}

		async processScript(element: Element, resourceURL: string, options: CaptureOptions, charset: string, batchRequest: BatchRequest<string>): Promise<void> {
			let content = getUpdatedResourceContent(resourceURL, options);
			if (content) {
				content = await toDataURI(content, "text/javascript", charset);
			} else {
				const result = await batchRequest.addURL(resourceURL, {
					asBinary: true,
					referrerPolicy: getReferrerPolicy(element),
					baseURI: options.baseURI,
					blockMixedContent: options.blockMixedContent,
					expectedType: "script"
				});
				content = result.content;
			}
			element.setAttribute("src", content);
		}

		async processWorklet(scriptElement: HTMLScriptElement, resourceURL: string, workletOptions: unknown, options: CaptureOptions, charset: string, batchRequest: BatchRequest<string>): Promise<void> {
			let { content } = await batchRequest.addURL(resourceURL, {
				asBinary: true,
				baseURI: options.baseURI,
				blockMixedContent: options.blockMixedContent,
				expectedType: "script"
			});
			if (workletOptions) {
				scriptElement.textContent += `  CSS.paintWorklet.addModule("${content}", ${JSON.stringify(workletOptions)});\n`;
			} else {
				scriptElement.textContent += `  CSS.paintWorklet.addModule("${content}");\n`;
			}
		}

		setMetaCSP(metaElement: HTMLMetaElement, options: CaptureOptions): void {
			metaElement.content = "default-src 'none'; font-src 'self' data:; img-src 'self' data:" + getLinkedImagesCSPSources(options) + "; style-src 'unsafe-inline'; media-src 'self' data:; script-src 'unsafe-inline' data:; object-src 'self' data:; frame-src 'self' data:; form-action 'none'; base-uri 'none';";
		}

		removeUnusedStylesheets(doc: Document): void {
			doc.querySelectorAll("link[rel*=stylesheet][rel*=alternate][title]").forEach(element => element.remove());
		}

		groupDuplicateImages(): void {
		}

		async removeUnusedGlyphs(stylesheets: Stylesheets, fonts: InlineFonts, options: CaptureOptions): Promise<void> {
			await Promise.all(this.getFontFacesGlyphRanges(stylesheets, options).map(async ({ urlNodes, ranges }) => {
				if (ranges) {
					await Promise.all(urlNodes.map(async urlNode => {
						const match = urlNode.value.match(REGEXP_BASE64_DATA_URI);
						if (match) {
							const [, prefix = "", contentType, data] = match;
							let binaryString;
							try {
								binaryString = atob(data);
							} catch {
								// a payload that is not base64 is left as the page wrote it
								return;
							}
							const content = new Uint8Array(binaryString.length);
							for (let index = 0; index < content.length; index++) {
								content[index] = binaryString.charCodeAt(index);
							}
							const result = await fontGlyphsMinifier.process(content, ranges, { brotli: util.brotli });
							if (result) {
								urlNode.value = prefix + await toDataURI(result, contentType);
							}
						}
					}));
				}
			}));
		}

		groupDuplicateFonts(stylesheets?: Stylesheets, fonts?: InlineFonts, options?: CaptureOptions): void {
			if (options.usedFonts && options.usedFonts.length) {
				const fontFaces: FontFaceInfo[] = [];
				const scopeIds = new Map<Element | null, number>();
				stylesheets.forEach(stylesheetInfo => {
					if (stylesheetInfo.stylesheet && stylesheetInfo.stylesheet.children) {
						const scope = stylesheetInfo.scope || null;
						if (!scopeIds.has(scope)) {
							scopeIds.set(scope, scopeIds.size);
						}
						const mediaScope = stylesheetInfo.mediaText ? "|media " + stylesheetInfo.mediaText : "";
						getFontFaces(stylesheetInfo.stylesheet.children, scopeIds.get(scope) + mediaScope, fontFaces);
					}
				});
				const families = new Map<string, FontFamilyInfo>();
				fontFaces.forEach(fontFace => {
					const fontKey = JSON.parse(this.getFontKey(fontFace.ruleData));
					const familyKey = fontFace.scope + JSON.stringify([fontKey[FONT_KEY_FAMILY_INDEX],
						fontKey[FONT_KEY_STYLE_INDEX], fontKey[FONT_KEY_STRETCH_INDEX]]);
					let family = families.get(familyKey);
					if (!family) {
						family = { name: fontKey[FONT_KEY_FAMILY_INDEX], groups: new Map(), mergeable: true };
						families.set(familyKey, family);
					}
					const source = this.getPropertyValue(fontFace.ruleData, "src");
					const range = this.getFontWeightRange(fontFace.ruleData);
					if (source && source.includes(DATA_URI_PREFIX) && range) {
						fontKey[FONT_KEY_WEIGHT_INDEX] = null;
						const groupKey = JSON.stringify(fontKey) + " " + source;
						const group = family.groups.get(groupKey);
						if (group) {
							group.push({ fontFace, range });
						} else {
							family.groups.set(groupKey, [{ fontFace, range }]);
						}
					} else {
						family.mergeable = false;
					}
				});
				families.forEach(family => this.mergeFontFaceWeights(family, options.usedFonts));
			}
		}

		// Every group of the family has to be merged or none of it: two groups that differ only in
		// unicode-range are one composite face, and merging one of them alone would leave a weight
		// matched by two faces that are no longer a composite, which CSS Fonts 4 §5.2 resolves in a way
		// that "can differ between multiple user agents". Requiring every group to span the same set of
		// weights is what keeps the merged faces a composite, and it also blocks the case where some
		// other face of the family sits inside the interval, since that face is a group of its own.
		mergeFontFaceWeights(family: FontFamilyInfo, usedFonts: UsedFont[]): void {
			const groups = Array.from(family.groups.values());
			const weightKey = (group: FontFaceGroup) => group.map(({ range }) => range.join("-")).sort().join(",");
			if (family.mergeable && groups.some(group => group.length > 1) &&
				groups.every(group => weightKey(group) == weightKey(groups[0]))) {
				const ranges = groups[0].map(({ range }) => range);
				const minWeight = Math.min(...ranges.map(([min]) => min));
				const maxWeight = Math.max(...ranges.map(([, max]) => max));
				const declared = (weight: number) => ranges.some(([min, max]) => weight >= min && weight <= max);
				const usedWeightInRange = usedFonts.some(([usedFamily, usedWeight]) => {
					const weight = Number(usedWeight);
					return usedFamily == family.name && weight > minWeight && weight < maxWeight && !declared(weight);
				});
				if (!usedWeightInRange) {
					groups.forEach(group => {
						const kept = group[group.length - 1];
						this.setFontWeightRange(kept.fontFace.ruleData, minWeight, maxWeight);
						group.forEach(({ fontFace }) => {
							if (fontFace != kept.fontFace) {
								fontFace.cssRules.remove(fontFace.cssRule);
							}
						});
					});
				}
			}
		}

		getFontWeightRange(ruleData: cssTree.Atrule): [number, number] {
			const value = this.getPropertyValue(ruleData, "font-weight");
			if (value === undefined) {
				return [DEFAULT_FONT_WEIGHT, DEFAULT_FONT_WEIGHT];
			}
			const weights = value.trim().split(/\s+/).map(weight => Number(getFontWeight(util.removeQuotes(weight))));
			if (weights.length <= 2 && weights.every(weight => Number.isFinite(weight))) {
				return [Math.min(...weights), Math.max(...weights)];
			}
		}

		setFontWeightRange(ruleData: cssTree.Atrule, minWeight: number, maxWeight: number): void {
			const value = cssTree.parse(minWeight == maxWeight ? String(minWeight) : minWeight + " " + maxWeight, { context: "value" });
			const declaration = ruleData.block.children.filter((node): node is cssTree.Declaration => node.type == "Declaration" && node.property == "font-weight").tail;
			if (declaration) {
				declaration.data.value = value;
			} else {
				ruleData.block.children.appendData({ type: "Declaration", property: "font-weight", important: false, value });
			}
		}

		async processFontFaceRule(ruleData: cssTree.Atrule, fontInfo: FontSource[], fontDeclarations: InlineFonts, fontTests: Map<string, boolean>, stats: FontStats): Promise<boolean> {
			const removedNodes = [];
			for (let node = ruleData.block.children.head; node; node = node.next) {
				if (node.data.type == "Declaration" && node.data.property == "src") {
					removedNodes.push(node);
				}
			}
			removedNodes.pop();
			removedNodes.forEach(node => ruleData.block.children.remove(node));
			const srcDeclaration = ruleData.block.children.filter((node): node is cssTree.Declaration => node.type == "Declaration" && node.property == "src").tail;
			if (srcDeclaration) {
				await Promise.all(fontInfo.map(async source => {
					if (fontTests.has(source.src)) {
						source.valid = fontTests.get(source.src);
					} else {
						if (FontFace && source.fontUrl) {
							const fontFace = new FontFace("test-font", source.src);
							try {
								let timeout;
								await Promise.race([
									fontFace.load().then(() => fontFace.loaded).then(() => { source.valid = true; globalThis.clearTimeout(timeout); }),
									new Promise<void>(resolve => timeout = globalThis.setTimeout(() => { source.valid = true; resolve(); }, FONT_MAX_LOAD_DELAY))
								]);
							} catch (error) {
								if (error.name == "NetworkError") {
									source.valid = true;
								} else {
									const urlNodes = cssTree.findAll(srcDeclaration.data, node => node.type == "Url");
									const declarationFontURLs = Array.from(fontDeclarations).find(([node]) => urlNodes.includes(node) && node.value == source.fontUrl);
									if (declarationFontURLs && declarationFontURLs[1].length) {
										const fontURL = declarationFontURLs[1][0];
										if (fontURL) {
											const fontFace = new FontFace("test-font", "url(" + fontURL + ")");
											try {
												let timeout;
												await Promise.race([
													fontFace.load().then(() => fontFace.loaded).then(() => { source.valid = true; globalThis.clearTimeout(timeout); }),
													new Promise<void>(resolve => timeout = globalThis.setTimeout(() => { source.valid = true; resolve(); }, FONT_MAX_LOAD_DELAY))
												]);
												// eslint-disable-next-line no-unused-vars
											} catch (error) {
												// ignored
											}
										}
									} else {
										source.valid = true;
									}
								}
							}
						} else {
							source.valid = true;
						}
						fontTests.set(source.src, source.valid);
					}
				}));
				const findSourceByFormat = (fontFormat: string, testValidity?: boolean) => util.findLast(fontInfo, source => !source.src.match(EMPTY_URL_SOURCE) && !source.tech && source.format == fontFormat && (!testValidity || source.valid));
				const filterSources = (fontSource: FontSource) => fontInfo.filter(source => source == fontSource || source.src.startsWith(LOCAL_SOURCE) || (source.tech && source.valid));
				stats.fonts.processed += fontInfo.length;
				stats.fonts.discarded += fontInfo.length;
				const woffFontFound =
					findSourceByFormat("woff2-variations", true) || findSourceByFormat("woff2", true) || findSourceByFormat("woff", true);
				if (woffFontFound) {
					fontInfo = filterSources(woffFontFound);
				} else {
					const ttfFontFound =
						findSourceByFormat("truetype-variations", true) || findSourceByFormat("truetype", true);
					if (ttfFontFound) {
						fontInfo = filterSources(ttfFontFound);
					} else {
						const otfFontFound =
							findSourceByFormat("opentype") || findSourceByFormat("embedded-opentype");
						if (otfFontFound) {
							fontInfo = filterSources(otfFontFound);
						} else {
							fontInfo = fontInfo.filter(source => !source.src.match(EMPTY_URL_SOURCE) && (source.valid) || source.src.startsWith(LOCAL_SOURCE));
						}
					}
				}
				stats.fonts.discarded -= fontInfo.length;
				if (!fontInfo.length) {
					return false;
				}
				fontInfo.reverse();
				try {
					srcDeclaration.data.value = cssTree.parse(fontInfo.map(fontSource => fontSource.src).join(","), { context: "value", parseCustomProperty: true });
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
			return true;
		}
	};
}

function flattenImportedStylesheets(stylesheet: cssTree.StyleSheet): string[] {
	if (cssTree.find(stylesheet, isNamespaceRule)) {
		const parts: StylesheetPart[] = [];
		collectStylesheetParts(stylesheet.children, [], parts);
		const groups: { namespaces: string, content: string }[] = [];
		parts.forEach(part => {
			const namespaces = part.namespaces.join("");
			let group = groups[groups.length - 1];
			if (!group || group.namespaces != namespaces) {
				group = { namespaces, content: namespaces };
				groups.push(group);
			}
			group.content += generateStylesheetPart(part);
		});
		if (groups.length) {
			return groups.map(group => group.content);
		}
	}
	return [cssTree.generate(stylesheet)];
}

function collectStylesheetParts(children: cssTree.List<cssTree.CssNode>, wrappers: cssTree.Atrule[], parts: StylesheetPart[]): void {
	const namespaces: string[] = [];
	let namespacesAllowed = true, part: StylesheetPart;
	children.forEach(ruleData => {
		const importedStylesheet = ruleData.type == "StyleSheet" && getImportedStylesheet(ruleData);
		if (importedStylesheet) {
			part = null;
			collectStylesheetParts(importedStylesheet.children, wrappers.concat(importedStylesheet.wrappers), parts);
		} else if (namespacesAllowed && isNamespaceRule(ruleData)) {
			namespaces.push(cssTree.generate(ruleData));
		} else {
			namespacesAllowed = namespacesAllowed && isStatementRule(ruleData);
			if (!part) {
				part = { namespaces, wrappers, rules: [] };
				parts.push(part);
			}
			part.rules.push(ruleData);
		}
	});
}

function getImportedStylesheet(stylesheet: cssTree.StyleSheet): { children: cssTree.List<cssTree.CssNode>, wrappers: cssTree.Atrule[] } {
	const wrappers: cssTree.Atrule[] = [];
	let children = stylesheet.children;
	for (let indexWrapper = 0; indexWrapper < stylesheet.importWrapperCount; indexWrapper++) {
		const ruleData = children.size == 1 && children.head.data;
		if (ruleData && ruleData.type == "Atrule" && ruleData.block) {
			wrappers.push(ruleData);
			children = ruleData.block.children;
		} else {
			return null;
		}
	}
	return { children, wrappers };
}

function generateStylesheetPart({ wrappers, rules }: StylesheetPart): string {
	let content = rules.map(ruleData => cssTree.generate(ruleData)).join("");
	for (let indexWrapper = wrappers.length - 1; indexWrapper >= 0; indexWrapper--) {
		const { name, prelude } = wrappers[indexWrapper];
		content = "@" + name + (prelude ? " " + cssTree.generate(prelude) : "") + "{" + content + "}";
	}
	return content;
}

function isNamespaceRule(ruleData: cssTree.CssNode): boolean {
	return ruleData.type == "Atrule" && !ruleData.block && ruleData.name.toLowerCase() == NAMESPACE_KEYWORD;
}

function isStatementRule(ruleData: cssTree.CssNode): boolean {
	return ruleData.type == "Atrule" && !ruleData.block && STATEMENT_KEYWORDS.includes(ruleData.name.toLowerCase());
}

function insertPrecedingStyleElement(element: Element): HTMLStyleElement {
	const styleElement = element.ownerDocument.createElement("style");
	const linkElement = isLinkElement(element);
	Array.from(element.attributes).forEach(({ name, value }) => {
		const attributeName = name.toLowerCase();
		if (attributeName != ID_ATTRIBUTE_NAME && !(linkElement && LINK_FETCH_ATTRIBUTE_NAMES.includes(attributeName))) {
			styleElement.setAttribute(name, value);
		}
	});
	element.parentNode.insertBefore(styleElement, element);
	return styleElement;
}

function getImportedLayerName(importNode: cssTree.Atrule): string {
	const layerNode = cssTree.find(importNode, node => node.type == "Layer") as cssTree.Layer;
	if (layerNode) {
		return layerNode.name;
	}
	const prelude = importNode.prelude;
	if (prelude && prelude.children) {
		for (let child = prelude.children.head; child; child = child.next) {
			if (child.data.type == "Identifier" && child.data.name.toLowerCase() == LAYER_KEYWORD) {
				return "";
			}
		}
	}
	return null;
}

function getFontFaces(cssRules: cssTree.List<cssTree.CssNode>, scope: string, fontFaces: FontFaceInfo[]): void {
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		const ruleData = cssRule.data;
		if (ruleData.type == "Atrule" && ruleData.name == "import" && ruleData.prelude && ruleData.prelude.children &&
			(ruleData.prelude.children.head.data as cssTree.Url).importedChildren) {
			getFontFaces((ruleData.prelude.children.head.data as cssTree.Url).importedChildren,
				scope + "|import " + cssTree.generate(ruleData.prelude), fontFaces);
		} else if (ruleData.type == "Atrule" && NESTED_AT_RULE_NAMES.includes(ruleData.name) && ruleData.block && ruleData.block.children) {
			getFontFaces(ruleData.block.children,
				scope + "|" + ruleData.name + " " + (ruleData.prelude ? cssTree.generate(ruleData.prelude) : ""), fontFaces);
		} else if (ruleData.type == "Atrule" && ruleData.name == "font-face" && ruleData.block && ruleData.block.children) {
			fontFaces.push({ ruleData, cssRule, cssRules, scope });
		}
	}
}

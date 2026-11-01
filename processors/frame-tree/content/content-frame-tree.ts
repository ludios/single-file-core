// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// Model-output: Claude Mythos 5.1
// Model-output: ChatGPT 6 Astra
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

import * as lazy from "./../../lazy/content/content-lazy-loader.ts";
import {
	ON_BEFORE_CAPTURE_EVENT_NAME,
	ON_AFTER_CAPTURE_EVENT_NAME,
	WIN_ID_ATTRIBUTE_NAME,
	HIDDEN_FRAME_ATTRIBUTE_NAME,
	WAIT_FOR_USERSCRIPT_PROPERTY_NAME,
	MESSAGE_PREFIX,
	preProcessDoc,
	testInvokedElement,
	serialize,
	postProcessDoc,
	getShadowRoot,
	initUserScriptHandler
} from "./../../../core/helper.ts";
import type { CaptureOptions, FrameData, FrameTree } from "./../../../core/types.ts";

const helper = {
	ON_BEFORE_CAPTURE_EVENT_NAME,
	ON_AFTER_CAPTURE_EVENT_NAME,
	WIN_ID_ATTRIBUTE_NAME,
	HIDDEN_FRAME_ATTRIBUTE_NAME,
	WAIT_FOR_USERSCRIPT_PROPERTY_NAME,
	preProcessDoc,
	testInvokedElement,
	serialize,
	postProcessDoc,
	getShadowRoot
};

const FRAMES_CSS_SELECTOR = "iframe, frame, object[type=\"text/html\"][data]";
const ALL_ELEMENTS_CSS_SELECTOR = "*";
const INIT_REQUEST_MESSAGE = "singlefile.frameTree.initRequest";
const ACK_INIT_REQUEST_MESSAGE = "singlefile.frameTree.ackInitRequest";
const CLEANUP_REQUEST_MESSAGE = "singlefile.frameTree.cleanupRequest";
const INIT_RESPONSE_MESSAGE = "singlefile.frameTree.initResponse";
const DOCUMENT_OPEN_EVENT = "single-file-document-open";
const GET_OPTIONS_MESSAGE = "singlefile.frameTree.getOptions";
const FRAME_OPTION_NAMES: (keyof CaptureOptions)[] = [
	"removeHiddenElements",
	"removeUnusedFonts",
	"removeUnusedGlyphs",
	"compressHTML",
	"autoSaveExternalSave",
	"moveStylesInHead",
	"blockVideos",
	"customStylesheet",
	"manifest",
	"loadDeferredContent",
	"loadDeferredContentMaxIdleTime",
	"loadDeferredContentKeepZoomLevel",
	"loadDeferredContentMinZoomFactor",
	"loadDeferredContentDispatchScrollEvent",
	"loadDeferredContentBlockCookies",
	"loadDeferredContentBlockStorage",
	"removeAlternativeImages",
	"removeDarkReader"
];
const TARGET_ORIGIN = "*";
const TIMEOUT_INIT_REQUEST_MESSAGE = 2000;
const TIMEOUT_INIT_RESPONSE_MESSAGE = 10000;
const TOP_WINDOW_ID = "0";
const WINDOW_ID_SEPARATOR = ".";
const TOP_WINDOW = globalThis.window == globalThis.top;

const browser = globalThis.browser;
const RUNTIME_MESSAGING = Boolean(browser && browser.runtime && browser.runtime.sendMessage);
const top = globalThis.top;
const MessageChannel = globalThis.MessageChannel;
const document = globalThis.document;
const JSON = globalThis.JSON;
const DOMParser = globalThis.DOMParser;

type FrameElement = Element & { contentDocument: Document, contentWindow: Window & typeof globalThis, scrolling?: string };
// The top frame's window when the extension's content script, whose global holds this module, runs there.
type SingleFileWindow = Window & { singlefile: { processors: { frameTree: { initResponse: typeof initResponse } } } };
// This window's state for a frame tree traversal
interface Session {
	frames?: FrameData[];
	requestTimeouts: Record<string, ReturnType<typeof globalThis.setTimeout>>;
	responseTimeouts?: Record<string, ReturnType<typeof globalThis.setTimeout>>;
	options?: CaptureOptions;
	resolve?: (frames: FrameTree) => void;
	requestedFrameId?: string;
	frameFallbacks?: Record<string, () => FrameData | undefined>;
}
// Messages between windows during traversal; method determines the payload
interface FrameTreeMessage {
	method?: string;
	sessionId: string;
	windowId?: string;
	options?: CaptureOptions;
	scrolling?: string;
	waitForFrames?: boolean;
	frames?: FrameData[];
	requestedFrameId?: string;
}

// In a content script, globalThis is the window; its declared type omits window members
const currentWindow = globalThis as Window & typeof globalThis;

let sessions: Map<string, Session> = globalThis.sessions;
if (!sessions) {
	sessions = globalThis.sessions = new Map();
}
// the sessions this frame has answered, see onMessage
let answeredSessions = globalThis._singleFile_answeredSessions;
if (!answeredSessions) {
	answeredSessions = globalThis._singleFile_answeredSessions = new Set();
}
let windowId;
if (TOP_WINDOW) {
	windowId = TOP_WINDOW_ID;
	if (browser && browser.runtime && browser.runtime.onMessage && browser.runtime.onMessage.addListener) {
		browser.runtime.onMessage.addListener(message => {
			if (message.method == INIT_RESPONSE_MESSAGE) {
				initResponse(message);
				return Promise.resolve({});
			} else if (message.method == ACK_INIT_REQUEST_MESSAGE) {
				clearFrameTimeout("requestTimeouts", message.sessionId, message.windowId);
				return Promise.resolve({});
			} else if (message.method == GET_OPTIONS_MESSAGE) {
				const session = sessions.get(message.sessionId);
				if (session) {
					return Promise.resolve({ options: session.options });
				}
			}
		});
	}
}
init();

export {
	getAsync,
	getSync,
	cleanup,
	initResponse,
	TIMEOUT_INIT_REQUEST_MESSAGE
};

// reopening the document removes these listeners, and the page-world hook announces the calls that
// reopen it, so they are added back once the call has returned
function init(): void {
	globalThis.addEventListener("message", onMessage, true);
	initUserScriptHandler();
	if (document) {
		document.addEventListener(DOCUMENT_OPEN_EVENT, onDocumentOpen);
	}
}

function onDocumentOpen(): void {
	void Promise.resolve().then(init);
}

async function onMessage(event: MessageEvent): Promise<void> {
	if (typeof event.data == "string" && event.data.startsWith(MESSAGE_PREFIX)) {
		event.preventDefault();
		event.stopPropagation();
		const message = JSON.parse(event.data.substring(MESSAGE_PREFIX.length));
		if (message.method == INIT_REQUEST_MESSAGE) {
			if (event.source) {
				sendMessage(event.source as Window, { method: ACK_INIT_REQUEST_MESSAGE, windowId: message.windowId, sessionId: message.sessionId });
			}
			// a frame is asked by the window whose walk reached the document it is in, and by its own
			// parent window too when that is of the same origin; and the extension evaluates this module
			// again in every frame at each save, so each copy hears each request. The frame answers a
			// session once, for the first request; the others are acknowledged, which clears their
			// timeouts, and nothing more
			if (!TOP_WINDOW && !answeredSessions.has(message.sessionId)) {
				answeredSessions.add(message.sessionId);
				globalThis.stop();
				if (!message.options && RUNTIME_MESSAGING) {
					message.options = await getOptions(message.sessionId);
				}
				if (message.options) {
					if (message.options.loadDeferredContent) {
						// not awaited, and the frame is serialized below before its deferred content starts
						// loading: waiting for it could outlast the time the parent waits for the answer
						void lazy.process(message.options);
					}
					try {
						await initRequestAsync(message);
					} catch (error) {
						// the top window waits for this frame until a deadline: answer at once instead, as an
						// empty frame
						sendInitResponse({ frames: [{ windowId: message.windowId, processed: true }], sessionId: message.sessionId });
						throw error;
					}
				} else {
					// no options to walk the frame with, as when the background relays no request for
					// them: answered at once as an empty frame too
					sendInitResponse({ frames: [{ windowId: message.windowId, processed: true }], sessionId: message.sessionId });
				}
			}
		} else if (message.method == ACK_INIT_REQUEST_MESSAGE) {
			clearFrameTimeout("requestTimeouts", message.sessionId, message.windowId);
		} else if (message.method == CLEANUP_REQUEST_MESSAGE) {
			cleanupRequest(message);
		} else if (message.method == INIT_RESPONSE_MESSAGE && sessions.get(message.sessionId)) {
			const port = event.ports[0];
			port.onmessage = event => initResponse(event.data);
		}
	}
}

function getAsync(options: CaptureOptions): Promise<FrameTree> {
	return new Promise<FrameTree>((resolve, reject) => {
		const sessionId = getNewSessionId();
		options = getFrameOptions(options);
		sessions.set(sessionId, {
			frames: [],
			requestTimeouts: {},
			responseTimeouts: {},
			options,
			resolve: frames => {
				frames.sessionId = sessionId;
				resolve(frames);
			}
		});
		initRequestAsync({ windowId, sessionId, options }).catch(reject);
	});
}

function getSync(options: CaptureOptions): FrameTree {
	const sessionId = getNewSessionId();
	options = getFrameOptions(options);
	sessions.set(sessionId, {
		frames: [],
		requestTimeouts: {},
		responseTimeouts: {},
		options
	});
	initRequestSync({ windowId, sessionId, options });
	const frames: FrameTree = sessions.get(sessionId).frames;
	frames.sessionId = sessionId;
	return frames;
}

function cleanup(sessionId: string): void {
	sessions.delete(sessionId);
	cleanupRequest({ windowId, sessionId });
}

function getNewSessionId(): string {
	return globalThis.crypto.getRandomValues(new Uint32Array(32)).join("");
}

function getFrameOptions(options: CaptureOptions): CaptureOptions {
	return JSON.parse(JSON.stringify(options, FRAME_OPTION_NAMES));
}

async function getOptions(sessionId: string): Promise<CaptureOptions | undefined> {
	try {
		const response = await browser.runtime.sendMessage({ method: GET_OPTIONS_MESSAGE, sessionId });
		return response && response.options;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function initRequestSync(message: FrameTreeMessage): void {
	const sessionId = message.sessionId;
	delete globalThis._singleFile_cleaningUp;
	if (!TOP_WINDOW) {
		windowId = globalThis.frameId = message.windowId;
	}
	processFrames(document, message.options, windowId, sessionId, false);
	if (!TOP_WINDOW) {
		sendInitResponse({ frames: [getFrameData(document, currentWindow, windowId, message.options, message.scrolling)], sessionId, requestedFrameId: getRequestedFrameId(document) && windowId });
		clearRequestedFrameId(document);
	}
}

async function initRequestAsync(message: FrameTreeMessage): Promise<void> {
	const sessionId = message.sessionId;
	delete globalThis._singleFile_cleaningUp;
	if (!TOP_WINDOW) {
		windowId = globalThis.frameId = message.windowId;
	}
	processFrames(document, message.options, windowId, sessionId, message.waitForFrames !== false);
	if (!TOP_WINDOW) {
		sendInitResponse({ frames: [getFrameData(document, currentWindow, windowId, message.options, message.scrolling)], sessionId, requestedFrameId: getRequestedFrameId(document) && windowId });
		clearRequestedFrameId(document);
	}
}

function cleanupRequest(message: FrameTreeMessage): void {
	answeredSessions.delete(message.sessionId);
	if (!globalThis._singleFile_cleaningUp) {
		globalThis._singleFile_cleaningUp = true;
		const sessionId = message.sessionId;
		cleanupFrames(getFrames(document), message.windowId, sessionId);
	}
}

function initResponse(message: FrameTreeMessage): void {
	const windowData = sessions.get(message.sessionId);
	if (windowData) {
		if (message.requestedFrameId) {
			windowData.requestedFrameId = message.requestedFrameId;
		}
		message.frames.forEach(messageFrameData => {
			let frameData: FrameData = windowData.frames.find(frameData => messageFrameData.windowId == frameData.windowId);
			if (!frameData) {
				frameData = { windowId: messageFrameData.windowId };
				windowData.frames.push(frameData);
			}
			if (!frameData.processed) {
				frameData.content = messageFrameData.content;
				frameData.baseURI = messageFrameData.baseURI;
				frameData.title = messageFrameData.title;
				frameData.url = messageFrameData.url;
				frameData.canvases = messageFrameData.canvases;
				frameData.fonts = messageFrameData.fonts;
				frameData.worklets = messageFrameData.worklets;
				frameData.stylesheets = messageFrameData.stylesheets;
				frameData.images = messageFrameData.images;
				frameData.posters = messageFrameData.posters;
				frameData.videos = messageFrameData.videos;
				frameData.usedFonts = messageFrameData.usedFonts;
				frameData.usedFontsCharacters = messageFrameData.usedFontsCharacters;
				frameData.shadowRoots = messageFrameData.shadowRoots;
				frameData.processed = messageFrameData.processed;
				frameData.scrollPosition = messageFrameData.scrollPosition;
				frameData.scrolling = messageFrameData.scrolling;
				frameData.adoptedStyleSheets = messageFrameData.adoptedStyleSheets;
				frameData.manifestData = messageFrameData.manifestData;
			}
			if (frameData.processed) {
				clearFrameTimeout("responseTimeouts", message.sessionId, frameData.windowId);
			} else if (!windowData.responseTimeouts[frameData.windowId]) {
				// a frame announced by the window that asks it, which may be a frame itself: it is waited for
				// as long as a request and then an answer may take, wherever on the way its acknowledgement
				// or its answer gets lost
				windowData.responseTimeouts[frameData.windowId] = globalThis.setTimeout(() => sendFrameFallback(message.sessionId, frameData.windowId), TIMEOUT_INIT_REQUEST_MESSAGE + TIMEOUT_INIT_RESPONSE_MESSAGE);
			}
		});
		const remainingFrames = windowData.frames.filter(frameData => !frameData.processed).length;
		if (!remainingFrames) {
			windowData.frames = windowData.frames.sort((frame1, frame2) => frame2.windowId.split(WINDOW_ID_SEPARATOR).length - frame1.windowId.split(WINDOW_ID_SEPARATOR).length);
			if (windowData.resolve) {
				if (windowData.requestedFrameId) {
					windowData.frames.forEach(frameData => {
						if (frameData.windowId == windowData.requestedFrameId) {
							frameData.requestedFrame = true;
						}
					});
				}
				windowData.resolve(windowData.frames);
			}
		}
	}
}

function processFrames(doc: Document, options: CaptureOptions, parentWindowId: string, sessionId: string, waitForFrames: boolean): void {
	const frameElements = getFrames(doc);
	markHiddenFrames(frameElements, options);
	processFramesAsync(doc, frameElements, options, parentWindowId, sessionId, waitForFrames);
	if (frameElements.length) {
		processFramesSync(doc, frameElements, options, parentWindowId, sessionId, waitForFrames);
	}
}

function processFramesAsync(doc: Document, frameElements: FrameElement[], options: CaptureOptions, parentWindowId: string, sessionId: string, waitForFrames: boolean): void {
	const frames: FrameData[] = [];
	let requestTimeouts;
	if (sessions.get(sessionId)) {
		requestTimeouts = sessions.get(sessionId).requestTimeouts;
	} else {
		requestTimeouts = {};
		sessions.set(sessionId, { requestTimeouts });
	}
	frameElements.forEach((frameElement, frameIndex) => {
		if (isHiddenFrame(frameElement)) {
			return;
		}
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		frameElement.setAttribute(helper.WIN_ID_ATTRIBUTE_NAME, windowId);
		frames.push({ windowId });
	});
	sendInitResponse({ frames, sessionId, requestedFrameId: getRequestedFrameId(doc) && parentWindowId });
	frameElements.forEach((frameElement, frameIndex) => {
		if (isHiddenFrame(frameElement)) {
			return;
		}
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		try {
			sendMessage(frameElement.contentWindow, { method: INIT_REQUEST_MESSAGE, windowId, sessionId, options: RUNTIME_MESSAGING ? undefined : options, scrolling: frameElement.scrolling, waitForFrames });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		setFrameFallback(sessionId, windowId, () => getSrcdocFrameData(frameElement, windowId, options, sessionId));
		requestTimeouts[windowId] = globalThis.setTimeout(() => sendFrameFallback(sessionId, windowId), TIMEOUT_INIT_REQUEST_MESSAGE);
	});
	clearRequestedFrameId(doc);
}

function processFramesSync(doc: Document, frameElements: FrameElement[], options: CaptureOptions, parentWindowId: string, sessionId: string, waitForFrames: boolean): void {
	const frames: FrameData[] = [];
	frameElements.forEach((frameElement, frameIndex) => {
		if (isHiddenFrame(frameElement)) {
			return;
		}
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		let frameDoc, frameWindow;
		try {
			frameDoc = frameElement.contentDocument;
			frameWindow = frameElement.contentWindow;
			frameWindow.stop();
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (frameDoc) {
			try {
				clearFrameTimeout("requestTimeouts", sessionId, windowId);
				processFrames(frameDoc, options, windowId, sessionId, waitForFrames);
				frames.push(getFrameData(frameDoc, frameWindow, windowId, options, frameElement.scrolling));
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				frames.push({ windowId, processed: true });
			}
		} else if (!waitForFrames) {
			// the frame is cross-origin or sandboxed, so its document is out of reach. Re-parsing
			// srcdoc is the only source left here, and it is markup only: no script has run and
			// nothing is rendered. When there is time to wait, the fallback is kept for the frames
			// that never answer instead, so a frame that does answer wins with its rendered data
			const fallbackFrameData = getFrameFallback(sessionId, windowId);
			if (fallbackFrameData) {
				clearFrameTimeout("requestTimeouts", sessionId, windowId);
				frames.push(fallbackFrameData);
			}
		}
	});
	sendInitResponse({ frames, sessionId, requestedFrameId: getRequestedFrameId(doc) && parentWindowId });
	clearRequestedFrameId(doc);
}

// the root of an XML document is an Element with no dataset
function getRequestedFrameId(doc: Document): string | undefined {
	const dataset = doc.documentElement.dataset;
	return dataset && dataset.requestedFrameId;
}

function clearRequestedFrameId(doc: Document): void {
	const dataset = doc.documentElement.dataset;
	if (dataset) {
		delete dataset.requestedFrameId;
	}
}

function clearFrameTimeout(type: "requestTimeouts" | "responseTimeouts", sessionId: string, windowId: string): void {
	const session = sessions.get(sessionId);
	if (session && session[type]) {
		const timeout = session[type][windowId];
		if (timeout) {
			globalThis.clearTimeout(timeout);
			delete session[type][windowId];
		}
	}
}

// answers for a frame that did not: from its srcdoc parsed, when it has one, or as an empty frame
function sendFrameFallback(sessionId: string, windowId: string): void {
	sendInitResponse({ frames: [getFrameFallback(sessionId, windowId) || { windowId, processed: true }], sessionId });
}

function setFrameFallback(sessionId: string, windowId: string, getFallbackFrameData: () => FrameData | undefined): void {
	const session = sessions.get(sessionId);
	if (session) {
		if (!session.frameFallbacks) {
			session.frameFallbacks = {};
		}
		session.frameFallbacks[windowId] = getFallbackFrameData;
	}
}

function getFrameFallback(sessionId: string, windowId: string): FrameData | undefined {
	const session = sessions.get(sessionId);
	const getFallbackFrameData = session && session.frameFallbacks && session.frameFallbacks[windowId];
	if (getFallbackFrameData) {
		return getFallbackFrameData();
	}
}

function getSrcdocFrameData(frameElement: FrameElement, windowId: string, options: CaptureOptions, sessionId: string): FrameData | undefined {
	const srcdoc = frameElement.getAttribute("srcdoc");
	if (srcdoc) {
		try {
			const frameDoc = new DOMParser().parseFromString(srcdoc, "text/html");
			processFrames(frameDoc, options, windowId, sessionId, false);
			return getFrameData(frameDoc, currentWindow, windowId, options, frameElement.scrolling);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
}

function cleanupFrames(frameElements: FrameElement[], parentWindowId: string, sessionId: string): void {
	frameElements.forEach((frameElement, frameIndex) => {
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		frameElement.removeAttribute(helper.WIN_ID_ATTRIBUTE_NAME);
		frameElement.removeAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME);
		try {
			sendMessage(frameElement.contentWindow, { method: CLEANUP_REQUEST_MESSAGE, windowId, sessionId });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	});
	frameElements.forEach((frameElement, frameIndex) => {
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		let frameDoc;
		try {
			frameDoc = frameElement.contentDocument;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (frameDoc) {
			try {
				cleanupFrames(getFrames(frameDoc), windowId, sessionId);
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		}
	});
}

function sendInitResponse(message: FrameTreeMessage): void {
	message.method = INIT_RESPONSE_MESSAGE;
	try {
		(top as SingleFileWindow).singlefile.processors.frameTree.initResponse(message);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		sendMessage(top, message, true);
	}
}

function sendMessage(targetWindow: Window, message: FrameTreeMessage, useChannel?: boolean): void {
	if (targetWindow == top && browser && browser.runtime && browser.runtime.sendMessage) {
		browser.runtime.sendMessage(message);
	} else {
		if (useChannel) {
			const channel = new MessageChannel();
			targetWindow.postMessage(MESSAGE_PREFIX + JSON.stringify({ method: message.method, sessionId: message.sessionId }), TARGET_ORIGIN, [channel.port2]);
			channel.port1.postMessage(message);
		} else {
			targetWindow.postMessage(MESSAGE_PREFIX + JSON.stringify(message), TARGET_ORIGIN);
		}
	}
}

function getFrameData(document: Document, win: Window & typeof globalThis, windowId: string, options: CaptureOptions, scrolling: string): FrameData {
	const docData = helper.preProcessDoc(document, win, options);
	const content = helper.serialize(document);
	helper.postProcessDoc(document, docData.markedElements, docData.invalidElements);
	const baseURI = document.baseURI.split("#")[0];
	return {
		windowId,
		content,
		baseURI,
		url: document.documentURI,
		title: document.title,
		canvases: docData.canvases,
		fonts: docData.fonts,
		worklets: docData.worklets,
		stylesheets: docData.stylesheets,
		images: docData.images,
		posters: docData.posters,
		videos: docData.videos,
		usedFonts: docData.usedFonts,
		usedFontsCharacters: docData.usedFontsCharacters,
		shadowRoots: docData.shadowRoots,
		scrollPosition: docData.scrollPosition,
		scrolling,
		adoptedStyleSheets: docData.adoptedStyleSheets,
		manifestData: docData.manifestData,
		processed: true
	};
}

function getFrames(document: Document | ShadowRoot): FrameElement[] {
	let frames = Array.from(document.querySelectorAll<FrameElement>(FRAMES_CSS_SELECTOR));
	document.querySelectorAll(ALL_ELEMENTS_CSS_SELECTOR).forEach(element => {
		const shadowRoot = helper.getShadowRoot(element);
		if (shadowRoot) {
			frames = frames.concat(...getFrames(shadowRoot));
		}
	});
	return frames;
}

// hidden frames are marked and left out of the tree: their content is dropped anyway when hidden
// elements are removed, and each one would otherwise cost up to the ack timeout; the frames keep
// their index in the list, which is what the cleanup numbers them by. A frame the saved page can
// still show, in a details element or a popover or dialog a button opens, is kept as preProcessDoc
// keeps the rest of that content
function markHiddenFrames(frameElements: FrameElement[], options: CaptureOptions): void {
	const invokedData = {};
	frameElements.forEach(frameElement => {
		if (options.removeHiddenElements && testHiddenFrame(frameElement) && !frameElement.closest("details") && !helper.testInvokedElement(frameElement, frameElement.ownerDocument, invokedData)) {
			frameElement.setAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME, "");
		} else {
			frameElement.removeAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME);
		}
	});
}

function isHiddenFrame(frameElement: FrameElement): boolean {
	return frameElement.getAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME) == "";
}

// a frame is a replaced element: nothing in it can overflow its box, and its document cannot undo
// the visibility set on the element, so a frame with no box or not painted shows nothing, whatever it
// holds; an opacity of 0 is left alone, it is how an embed fades in once loaded
function testHiddenFrame(frameElement: FrameElement): boolean {
	try {
		const win = frameElement.ownerDocument.defaultView;
		const computedStyle = win.getComputedStyle(frameElement);
		if (computedStyle.getPropertyValue("display") == "none" || computedStyle.getPropertyValue("visibility") == "hidden") {
			return true;
		}
		const boundingRect = frameElement.getBoundingClientRect();
		return !boundingRect.width && !boundingRect.height;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return false;
	}
}

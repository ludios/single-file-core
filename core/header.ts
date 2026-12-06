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

import { HEADER_ATTRIBUTE_PREFIX, CHECKSUM_ATTRIBUTE_NAME, FILLER_ATTRIBUTE_NAME, CHECKSUM_PLACEHOLDER, FILLER_PLACEHOLDER } from "../modules/checksum.ts";

// What a saved page says about itself in attributes of its root start tag, one fact each, where a
// reader finds them in the first bytes of the file without parsing the comment that follows. The
// comment stays as it has always been written, and the URL, the date and the infobar text it holds
// are repeated here.
const HEADER_VERSION = "1";
const HEADER_VERSION_ATTRIBUTE_NAME = HEADER_ATTRIBUTE_PREFIX + "header";
// in the order they are written, behind the two attributes of the checksum
const HEADER_NAMES = [
	"url",
	"saved",
	"info",
	"scope",
	"operation",
	"extension",
	"extension-commit",
	"core-commit",
	"resources-embedded",
	"resources-failed",
	"resources-blocked",
	"resources-rejected",
	"resources-oversized",
	"browser",
	"viewport"
];
const BROWSER_PATTERNS: [RegExp, string][] = [
	[/\bEdg\/(\d+)/, "Edge"],
	[/\bOPR\/(\d+)/, "Opera"],
	[/\bVivaldi\/(\d+)/, "Vivaldi"],
	[/\bFirefox\/(\d+)/, "Firefox"],
	// headless Chrome names itself HeadlessChrome
	[/Chrome\/(\d+)/, "Chrome"],
	[/\bVersion\/(\d+).* Safari\//, "Safari"]
];

export {
	hasHeader,
	getHeader,
	setHeader,
	removeHeader,
	getSavedDate,
	getBrowser,
	getViewport
};

// The facts of a header by name, e.g. "saved" for the attribute data-sf-saved.
type Header = Record<string, string>;

export type { Header };

function hasHeader(doc: Document): boolean {
	return doc.documentElement.hasAttribute(HEADER_VERSION_ATTRIBUTE_NAME);
}

// Returns the header of a page saved with one of this version, and undefined for any other page:
// the facts of a later version may not mean what they mean here.
function getHeader(doc: Document): Header | undefined {
	const rootElement = doc.documentElement;
	if (rootElement.getAttribute(HEADER_VERSION_ATTRIBUTE_NAME) == HEADER_VERSION) {
		const header: Header = {};
		HEADER_NAMES.forEach(name => {
			if (rootElement.hasAttribute(HEADER_ATTRIBUTE_PREFIX + name)) {
				header[name] = rootElement.getAttribute(HEADER_ATTRIBUTE_PREFIX + name);
			}
		});
		return header;
	}
	return undefined;
}

// Writes the header in front of the other attributes of the root element, in place of the one it
// has. A fact without a value is left out. The checksum is left to be filled in the serialized page.
function setHeader(doc: Document, header: Header): void {
	const rootElement = doc.documentElement;
	removeHeader(doc);
	const attributes = Array.from(rootElement.attributes);
	attributes.forEach(attribute => rootElement.removeAttributeNode(attribute));
	rootElement.setAttribute(CHECKSUM_ATTRIBUTE_NAME, CHECKSUM_PLACEHOLDER);
	rootElement.setAttribute(FILLER_ATTRIBUTE_NAME, FILLER_PLACEHOLDER);
	rootElement.setAttribute(HEADER_VERSION_ATTRIBUTE_NAME, HEADER_VERSION);
	HEADER_NAMES.forEach(name => {
		if (header[name]) {
			rootElement.setAttribute(HEADER_ATTRIBUTE_PREFIX + name, header[name]);
		}
	});
	attributes.forEach(attribute => rootElement.setAttributeNode(attribute));
}

// Removes the header of a page, with the attributes a later version may have added to it.
function removeHeader(doc: Document): void {
	const rootElement = doc.documentElement;
	Array.from(rootElement.attributes).filter(attribute => attribute.name.startsWith(HEADER_ATTRIBUTE_PREFIX)).forEach(attribute => rootElement.removeAttributeNode(attribute));
}

// The date in UTC to the second, e.g. 2026-12-06T14:03:11Z, or undefined when it is not one.
function getSavedDate(date: Date | string): string | undefined {
	const time = date ? new Date(date).getTime() : NaN;
	if (!isNaN(time)) {
		return new Date(time).toISOString().replace(/\.\d+Z$/, "Z");
	}
	return undefined;
}

// The name and the major version of the browser, e.g. Firefox 146.
function getBrowser(win: Window): string | undefined {
	const userAgent = win.navigator && win.navigator.userAgent;
	if (userAgent) {
		for (const [pattern, name] of BROWSER_PATTERNS) {
			const match = userAgent.match(pattern);
			if (match) {
				return name + " " + match[1];
			}
		}
	}
	return undefined;
}

// The size of the viewport in CSS pixels and the device pixel ratio, e.g. 1280x720@2: they decide
// which of the alternative images of the page the browser loaded, and so which ones were saved.
function getViewport(win: Window): string | undefined {
	if (win.innerWidth && win.innerHeight && win.devicePixelRatio) {
		return win.innerWidth + "x" + win.innerHeight + "@" + Math.round(win.devicePixelRatio * 100) / 100;
	}
	return undefined;
}

/*
 * Copyright 2010-2020 Gildas Lormeau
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

import * as serializer from "./modules/html-serializer.ts";
import { formatFilename } from "./modules/template-formatter.ts";
import * as infobar from "./core/infobar.ts";
import { getInstance } from "./core/util.ts";
import * as zip from "./vendor/zip/zip.js";
import { extract } from "./processors/compression/compression-extract.ts";
import { display } from "./processors/compression/compression-display.ts";
import * as notes from "./core/notes.ts";
import { HEADER_ATTRIBUTE_PREFIX } from "./modules/checksum.ts";
import { getHeader, setHeader, getSavedDate } from "./core/header.ts";
import { setChecksum } from "./modules/checksum.ts";
import type { Header } from "./core/header.ts";
import type { CaptureOptions } from "./core/types.ts";

const util = getInstance();
const helper = {
	serialize(doc: Document, compressHTML?: boolean): string {
		return serializer.process(doc, compressHTML);
	},
	getDoctypeString(doc: Document): string {
		return util.getDoctypeString(doc);
	},
	appendInfobar(doc: Document, options: infobar.InfobarOptions, useShadowRoot?: boolean): void {
		return infobar.appendInfobar(doc, options, useShadowRoot);
	},
	extractInfobarData(doc: Document): infobar.InfobarData {
		return infobar.extractInfobarData(doc);
	},
	// the header of the page, when it has one, gets the text as the comment does
	updateInfobarContent(doc: Document, infobarContent: string): boolean {
		const updated = infobar.updateInfobarContent(doc, infobarContent);
		if (updated && getHeader(doc)) {
			doc.documentElement.setAttribute(HEADER_ATTRIBUTE_PREFIX + "info", (infobarContent || "").split("\n").map(line => line.trim()).join("\n").trim());
		}
		return updated;
	},
	// Writes the header of a page the editor saves: what the header of the page said, or what its
	// comment says when it had none, then the facts given.
	updateHeader(doc: Document, header: Header): void {
		const savedHeader = getHeader(doc);
		let infobarData;
		try {
			infobarData = infobar.extractInfobarData(doc);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// a comment which names SingleFile without being its comment
		}
		const commentHeader = infobarData && { url: infobarData.saveUrl, saved: getSavedDate(infobarData.saveDate), info: infobarData.infobarContent };
		setHeader(doc, Object.assign({}, savedHeader || commentHeader, header));
	},
	setChecksum(content: string): string {
		return setChecksum(content);
	},
	displayIcon(doc: Document, useShadowRoot?: boolean, options: CaptureOptions = {}): void {
		return infobar.displayIcon(doc, useShadowRoot, options);
	},
	fixInvalidNesting(document: Document, preventCleanup = false): void {
		return util.fixInvalidNesting(document, preventCleanup);
	},
	markInvalidNesting(document: Document): void {
		return util.markInvalidNesting(document);
	},
	zip,
	extract,
	display,
	formatFilename,
	notes,
	INFOBAR_TAGNAME: infobar.INFOBAR_TAGNAME,
	NESTING_TRACK_ID_ATTRIBUTE_NAME: util.NESTING_TRACK_ID_ATTRIBUTE_NAME
};

export {
	helper
};
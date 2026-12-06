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

import { HEADER_ATTRIBUTE_PREFIX } from "./checksum.ts";

const VOID_TAG_NAMES = ["AREA", "BASE", "BASEFONT", "BGSOUND", "BR", "COL", "COMMAND", "EMBED", "FRAME", "HR", "IMG", "INPUT", "KEYGEN", "LINK", "META", "PARAM", "SOURCE", "TRACK", "WBR"];
const HTML_PARSER_NAMESPACE_URIS = ["http://www.w3.org/1999/xhtml", "http://www.w3.org/2000/svg", "http://www.w3.org/1998/Math/MathML"];

const Node_ELEMENT_NODE = 1;
const Node_TEXT_NODE = 3;
const Node_CDATA_SECTION_NODE = 4;
const Node_PROCESSING_INSTRUCTION_NODE = 7;
const Node_COMMENT_NODE = 8;

// see https://www.w3.org/TR/html5/syntax.html#optional-tags
const OMITTED_START_TAGS = [
	{ tagName: "HEAD", accept: element => !element.childNodes.length || element.childNodes[0].nodeType == Node_ELEMENT_NODE },
	{ tagName: "BODY", accept: element => !element.childNodes.length }
];
const OMITTED_END_TAGS = [
	{ tagName: "HTML", accept: next => !next || next.nodeType != Node_COMMENT_NODE },
	{ tagName: "HEAD", accept: next => !next || (next.nodeType != Node_COMMENT_NODE && (next.nodeType != Node_TEXT_NODE || !startsWithSpaceChar(next.textContent))) },
	{ tagName: "BODY", accept: next => !next || next.nodeType != Node_COMMENT_NODE },
	{ tagName: "LI", accept: (next, element) => (!next && element.parentElement && (getTagName(element.parentElement) == "UL" || getTagName(element.parentElement) == "OL")) || (next && ["LI"].includes(getTagName(next))) },
	{ tagName: "DT", accept: next => !next || ["DT", "DD"].includes(getTagName(next)) },
	{ tagName: "P", accept: next => next && ["ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DETAILS", "DIV", "DL", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "UL"].includes(getTagName(next)) },
	{ tagName: "DD", accept: next => !next || ["DT", "DD"].includes(getTagName(next)) },
	{ tagName: "RT", accept: next => !next || ["RT", "RP"].includes(getTagName(next)) },
	{ tagName: "RP", accept: next => !next || ["RT", "RP"].includes(getTagName(next)) },
	{ tagName: "OPTGROUP", accept: next => !next || ["OPTGROUP"].includes(getTagName(next)) },
	{ tagName: "OPTION", accept: next => !next || ["OPTION", "OPTGROUP"].includes(getTagName(next)) },
	{ tagName: "COLGROUP", accept: next => !next || (next.nodeType != Node_COMMENT_NODE && (next.nodeType != Node_TEXT_NODE || !startsWithSpaceChar(next.textContent))) },
	{ tagName: "CAPTION", accept: next => !next || (next.nodeType != Node_COMMENT_NODE && (next.nodeType != Node_TEXT_NODE || !startsWithSpaceChar(next.textContent))) },
	{ tagName: "THEAD", accept: next => !next || ["TBODY", "TFOOT"].includes(getTagName(next)) },
	{ tagName: "TBODY", accept: next => !next || ["TBODY", "TFOOT"].includes(getTagName(next)) },
	{ tagName: "TFOOT", accept: next => !next },
	{ tagName: "TR", accept: next => !next || ["TR"].includes(getTagName(next)) },
	{ tagName: "TD", accept: next => !next || ["TD", "TH"].includes(getTagName(next)) },
	{ tagName: "TH", accept: next => !next || ["TD", "TH"].includes(getTagName(next)) }
];
const TEXT_NODE_TAGS = ["STYLE", "SCRIPT", "XMP", "IFRAME", "NOEMBED", "NOFRAMES", "PLAINTEXT", "NOSCRIPT"];

export {
	process
};

function process(doc: Document, compressHTML?: boolean, omittedEndTagElements?: Set<Element>): string {
	const docType: DocumentType & { internalSubset?: string } = doc.doctype;
	let docTypeString = "";
	if (docType) {
		docTypeString = "<!DOCTYPE " + docType.nodeName;
		if (docType.publicId) {
			docTypeString += " PUBLIC \"" + docType.publicId + "\"";
			if (docType.systemId)
				docTypeString += " \"" + docType.systemId + "\"";
		} else if (docType.systemId)
			docTypeString += " SYSTEM \"" + docType.systemId + "\"";
		if (docType.internalSubset)
			docTypeString += " [" + docType.internalSubset + "]";
		docTypeString += "> ";
	}
	return docTypeString + serialize(doc.documentElement, compressHTML, omittedEndTagElements);
}

function serialize(node: Node, compressHTML: boolean, omittedEndTagElements: Set<Element>): string {
	if (node.nodeType == Node_TEXT_NODE || node.nodeType == Node_CDATA_SECTION_NODE) {
		return serializeTextNode(node as Text);
	} else if (node.nodeType == Node_COMMENT_NODE) {
		return serializeCommentNode(node as Comment);
	} else if (node.nodeType == Node_PROCESSING_INSTRUCTION_NODE) {
		return serializeProcessingInstructionNode(node as ProcessingInstruction);
	} else if (node.nodeType == Node_ELEMENT_NODE) {
		return serializeElement(node as Element, compressHTML, omittedEndTagElements);
	} else {
		return "";
	}
}

function serializeTextNode(textNode: Text): string {
	const parentElement = textNode.parentElement;
	const parentTagName = parentElement && getTagName(parentElement);
	if (!parentTagName || TEXT_NODE_TAGS.includes(parentTagName)) {
		if (parentTagName == "STYLE" || (parentTagName == "SCRIPT" && [null, "", "text/javascript"].includes(parentElement.getAttribute("type")))) {
			return textNode.textContent.replace(/<\//gi, "<\\/");
		}
		return textNode.textContent;
	} else {
		return textNode.textContent.replace(/&/g, "&amp;").replace(/\u00a0/g, "&nbsp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}
}

function serializeCommentNode(commentNode: Comment): string {
	return "<!--" + escapeCommentData(commentNode.textContent) + "-->";
}

// A comment the parser produced never holds "-->", but a script can create one that does, or one
// starting with ">" or "->" or ending with "<!-", and written out as is it would end early and let
// the rest of its text in as markup. The archive extractor escapes its own comments the same way.
function escapeCommentData(value: string): string {
	let data = value.replace(/--(!?)>/g, "--$1 >");
	if (data.startsWith(">") || data.startsWith("->")) {
		data = " " + data;
	}
	if (data.endsWith("<!-")) {
		data += " ";
	}
	return data;
}

// Parsed as HTML, a processing instruction ends at the first ">", whether the parser makes it one or,
// as older parsers do, a bogus comment, and a script can create one with a ">" in its data, which
// would let the rest of the data in as markup.
function serializeProcessingInstructionNode(processingInstructionNode: ProcessingInstruction): string {
	const data = processingInstructionNode.data.replace(/>/g, "&gt;");
	return "<?" + processingInstructionNode.target + (data ? " " + data : "") + "?>";
}

function serializeElement(element: Element, compressHTML: boolean, omittedEndTagElements: Set<Element>): string {
	const tagName = getTagName(element);
	const omittedStartTag = compressHTML && OMITTED_START_TAGS.find(omittedStartTag => tagName == getTagName(omittedStartTag) && omittedStartTag.accept(element));
	let content = "";
	if (!omittedStartTag || element.attributes.length) {
		content = "<" + tagName.toLowerCase();
		Array.from(element.attributes).forEach(attribute => content += serializeAttribute(attribute, element, compressHTML));
		content += ">";
	}
	if (tagName == "TEMPLATE" && !element.childNodes.length) {
		content += element.innerHTML;
	} else {
		Array.from(element.childNodes).forEach(childNode => content += serialize(childNode, compressHTML, omittedEndTagElements));
	}
	const omittedEndTag = (omittedEndTagElements && omittedEndTagElements.has(element)) || compressHTML && OMITTED_END_TAGS.find(omittedEndTag => tagName == getTagName(omittedEndTag) && omittedEndTag.accept(element.nextSibling, element));
	if (!omittedEndTag && !VOID_TAG_NAMES.includes(tagName)) {
		content += "</" + tagName.toLowerCase() + ">";
	}
	return content;
}

function serializeAttribute(attribute: Attr, element: Element, compressHTML: boolean): string {
	const name = attribute.name;
	let content = "";
	if (!name.match(/["'>/=]/)) {
		let value = attribute.value;
		if (compressHTML && name == "class") {
			value = Array.from(element.classList).map(className => className.trim()).join(" ");
		}
		// the header of a saved page is read without an HTML parser: its attributes keep their double
		// quotes, and no attribute of the root holds a ">" a reader could take for the end of its
		// start tag
		const rootAttribute = element == element.ownerDocument.documentElement;
		let simpleQuotesValue;
		value = value.replace(/&/g, "&amp;").replace(/\u00a0/g, "&nbsp;");
		if (rootAttribute) {
			value = value.replace(/</g, "&lt;").replace(/>/g, "&gt;");
			if (name.startsWith(HEADER_ATTRIBUTE_PREFIX)) {
				compressHTML = false;
			}
		}
		if (value.includes("\"")) {
			if (value.includes("'") || !compressHTML) {
				value = value.replace(/"/g, "&quot;");
			} else {
				simpleQuotesValue = true;
			}
		}
		const invalidUnquotedValue = !compressHTML || value.match(/[ \t\n\f\r'"`=<>]/);
		content += " ";
		const namespaceURI = attribute.namespaceURI;
		const localName = attribute.localName || name;
		if (!namespaceURI) {
			content += name;
		} else if (namespaceURI == "http://www.w3.org/XML/1998/namespace") {
			content += "xml:" + localName;
		} else if (namespaceURI == "http://www.w3.org/2000/xmlns/") {
			if (localName === "xmlns") {
				content += "xmlns";
			} else {
				content += "xmlns:" + localName;
			}
		} else if (namespaceURI == "http://www.w3.org/1999/xlink") {
			content += "xlink:" + localName;
		} else if (attribute.prefix) {
			content += attribute.prefix + ":" + localName;
		} else {
			content += name;
		}
		if (value != "") {
			content += "=";
			if (invalidUnquotedValue) {
				content += simpleQuotesValue ? "'" : "\"";
			}
			content += value;
			if (invalidUnquotedValue) {
				content += simpleQuotesValue ? "'" : "\"";
			}
		}
	}
	return content;
}

function startsWithSpaceChar(textContent: string): boolean {
	return Boolean(textContent.match(/^[ \t\n\f\r]/));
}

// The upper-cased tag name of an element, or of an entry of the omitted-tag tables; undefined for
// a node of another kind, which the end-tag tests pass as the next sibling. A prefixed element of the
// XHTML, SVG or MathML namespace gives its local name, which the HTML parser puts back in its namespace.
function getTagName(node: { tagName?: string, prefix?: string | null, localName?: string, namespaceURI?: string | null }): string {
	const tagName = node.prefix && node.localName && HTML_PARSER_NAMESPACE_URIS.includes(node.namespaceURI) ? node.localName : node.tagName;
	return tagName && tagName.toUpperCase();
}
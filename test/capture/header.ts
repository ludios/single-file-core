import { crc32 } from "node:zlib";
import { capture, captureArchive, capturePageData, frameData, html, WIN_ID_ATTRIBUTE_NAME } from "./common.ts";

// A saved page says what it is in data-sf-* attributes at the start of its root start tag: the
// CRC-32 of the file and its filler, the version of this header, then one fact per attribute. The
// comment that follows stays as upstream writes it, since readers outside this project find the URL
// and the date by their place in it, and the header repeats them. A page saved again keeps what was
// true of its capture, and says that it was saved again.
const { getBrowser, getViewport, getSavedDate } = await import("../../core/header.ts");
const { helper: editorHelper } = await import("../../single-file-editor-helper.ts");
const { getChecksumStatus } = await import("../../modules/checksum.ts");

const PAGE_URL = "https://example.com/page.html?a=1&b=2";
const OTHER_URL = "https://example.org/other.html";
const PAGE = "<!DOCTYPE html><html lang=\"en\" class=\"a b\"><head><title>t</title></head><body><p>one</p><div>two</div></body></html>";
const UPSTREAM_PAGE = "<!DOCTYPE html> <html lang=\"en\"><!--\n Page saved with SingleFile \n url: https://example.com/first.html \n saved date: Sun Dec 06 2026 14:03:11 GMT+0000 (Coordinated Universal Time)\n--><head></head><body><p>one</p></body></html>";
const UNDATED_UPSTREAM_PAGE = "<!DOCTYPE html> <html><!--\n Page saved with SingleFile \n url: https://example.com/first.html \n--><head></head><body></body></html>";
const ROOT_START_TAG_PATTERN = /<html[^>]*>/;
const SAVED_DATE_PATTERN = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const OPTIONS = { url: PAGE_URL, content: PAGE, insertSingleFileComment: true };
const resources = { [PAGE_URL]: { body: PAGE }, [OTHER_URL]: { body: PAGE } };
const encoder = new TextEncoder();

let failed = false;

{
	const content = await capture(resources, OPTIONS);
	const attributes = getAttributes(content);
	const names = Object.keys(attributes);
	check("a page: the header comes first, then the attributes the root had", names, ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-url", "data-sf-saved", "data-sf-scope", "data-sf-operation", "data-sf-resources-embedded", "data-sf-resources-failed", "data-sf-resources-blocked", "data-sf-resources-rejected", "data-sf-resources-oversized", "lang", "class"]);
	check("a page: the root start tag is the first thing after the doctype", content.startsWith("<!DOCTYPE html> <html data-sf-crc32=\"" + attributes["data-sf-crc32"] + "\" data-sf-crc32-filler=\"" + attributes["data-sf-crc32-filler"] + "\" data-sf-header=\"1\" "), true);
	check("a page: the CRC-32 of the file is the one it shows", crc32(encoder.encode(content)).toString(16).padStart(8, "0"), attributes["data-sf-crc32"]);
	check("a page: the URL", attributes["data-sf-url"], PAGE_URL);
	check("a page: the scope", attributes["data-sf-scope"], "page");
	check("a page: the operation", attributes["data-sf-operation"], "capture");
	check("a page: the date is in UTC to the second", SAVED_DATE_PATTERN.test(attributes["data-sf-saved"]), true);
	const comment = content.substring(content.indexOf("<!--") + 4, content.indexOf("-->"));
	check("a page: the comment follows the root start tag", content.indexOf("<!--"), content.match(ROOT_START_TAG_PATTERN)[0].length + content.indexOf("<html"));
	check("a page: the comment starts as upstream writes it", comment.startsWith("\n Page saved with SingleFile \n url: " + PAGE_URL + " \n saved date: "), true);
	check("a page: the date of the header is the date of the comment", attributes["data-sf-saved"], getSavedDate(comment.split("saved date: ")[1].trim()));
	check("a page: the attributes of the root keep their values", [attributes.lang, attributes.class], ["en", "a b"]);
}

{
	const content = await capture(resources, { ...OPTIONS, removeSavedDate: true });
	check("without the saved date: the header has none either", "data-sf-saved" in getAttributes(content), false);
	check("without the saved date: the checksum holds", getChecksum(content), getAttributes(content)["data-sf-crc32"]);
}

{
	const info = "a \"quoted\" <b>note</b> --> & more\nsecond line";
	const content = await capture(resources, { ...OPTIONS, infobarTemplate: info.replace("\n", "\\n") });
	const rootStartTag = content.match(ROOT_START_TAG_PATTERN)[0];
	check("an infobar text: the root start tag ends where the comment starts", content.substring(content.indexOf("<html") + rootStartTag.length).startsWith("<!--\n Page saved with SingleFile"), true);
	check("an infobar text: the header gives it back as it was", getAttributes(content)["data-sf-info"], info);
	check("an infobar text: the checksum holds", getChecksum(content), getAttributes(content)["data-sf-crc32"]);
}

{
	const content = await capture(resources, { ...OPTIONS, compressHTML: true });
	const rootStartTag = content.match(ROOT_START_TAG_PATTERN)[0];
	check("compressed HTML: the header keeps its quotes", /^<html data-sf-crc32="[0-9a-f]{8}" data-sf-crc32-filler="[0-7]{12}" data-sf-header="1" data-sf-url="[^"]+" data-sf-saved="[^"]+" data-sf-scope="page" data-sf-operation="capture"( data-sf-resources-[a-z]+="0"){5} lang=en class="a b">$/.test(rootStartTag), true);
	check("compressed HTML: the URL keeps its ampersand escaped", rootStartTag.includes("data-sf-url=\"https://example.com/page.html?a=1&amp;b=2\""), true);
	check("compressed HTML: the checksum holds", getChecksum(content), getAttributes(content)["data-sf-crc32"]);
}

{
	const content = await capture(resources, { ...OPTIONS, applicationVersion: "1.29.0", applicationCommit: "e".repeat(40), coreCommit: "6".repeat(40) + "-dirty" });
	const attributes = getAttributes(content);
	check("the builds: the version and the commits", [attributes["data-sf-extension"], attributes["data-sf-extension-commit"], attributes["data-sf-core-commit"]], ["1.29.0", "e".repeat(40), "6".repeat(40) + "-dirty"]);
	check("the builds: they come after the operation", Object.keys(attributes).slice(6, 10), ["data-sf-operation", "data-sf-extension", "data-sf-extension-commit", "data-sf-core-commit"]);
}

{
	const content = await capture(resources, { ...OPTIONS, selectedElementsSelector: "p" });
	check("a selection: the scope", getAttributes(content)["data-sf-scope"], "selection");
	check("a selection: the rest of the page is gone", content.includes("two"), false);
}

{
	const content = await capture(resources, { ...OPTIONS, requestedFrame: true });
	check("a frame of the page: the scope", getAttributes(content)["data-sf-scope"], "frame");
}

// saved again: the URL, the date and the scope of the capture stay, like the browser and the
// viewport it was made with, and the builds are those which wrote the file
{
	const first = (await capture(resources, { ...OPTIONS, selectedElementsSelector: "p", applicationVersion: "1.0.0", coreCommit: "1".repeat(40) }))
		.replace("data-sf-operation=\"capture\"", "data-sf-operation=\"capture\" data-sf-browser=\"Firefox 146\" data-sf-viewport=\"1280x720@2\" data-sf-saved=\"x\"")
		.replace(/ data-sf-saved="[^"x]+"/, " data-sf-saved=\"2020-01-02T03:04:05Z\"").replace(" data-sf-saved=\"x\"", "");
	const content = await capture({ [OTHER_URL]: { body: first } }, { url: OTHER_URL, content: first, insertSingleFileComment: true, applicationVersion: "2.0.0", infobarTemplate: "note" });
	const attributes = getAttributes(content);
	check("saved again: the facts of the header", Object.keys(attributes), ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-url", "data-sf-saved", "data-sf-info", "data-sf-scope", "data-sf-operation", "data-sf-extension", "data-sf-resources-embedded", "data-sf-resources-failed", "data-sf-resources-blocked", "data-sf-resources-rejected", "data-sf-resources-oversized", "data-sf-browser", "data-sf-viewport", "lang", "class"]);
	check("saved again: the operation", attributes["data-sf-operation"], "resave");
	check("saved again: the URL of the capture", attributes["data-sf-url"], PAGE_URL);
	check("saved again: the date of the capture", attributes["data-sf-saved"], "2020-01-02T03:04:05Z");
	check("saved again: the scope of the capture", attributes["data-sf-scope"], "selection");
	check("saved again: the browser and the viewport of the capture", [attributes["data-sf-browser"], attributes["data-sf-viewport"]], ["Firefox 146", "1280x720@2"]);
	check("saved again: the version of the build which wrote the file", attributes["data-sf-extension"], "2.0.0");
	check("saved again: the commit of a build which did not write it is gone", "data-sf-core-commit" in attributes, false);
	check("saved again: the infobar text of this save", attributes["data-sf-info"], "note");
	check("saved again: one comment", content.split("Page saved with SingleFile").length, 2);
	check("saved again: the checksum holds", getChecksum(content), attributes["data-sf-crc32"]);
}

{
	const content = await capture({ [OTHER_URL]: { body: UPSTREAM_PAGE } }, { url: OTHER_URL, content: UPSTREAM_PAGE, insertSingleFileComment: true });
	const attributes = getAttributes(content);
	check("a page of upstream saved again: the facts of the header", Object.keys(attributes), ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-url", "data-sf-saved", "data-sf-operation", "lang"]);
	check("a page of upstream saved again: the URL of its comment", attributes["data-sf-url"], "https://example.com/first.html");
	check("a page of upstream saved again: the date of its comment", attributes["data-sf-saved"], "2026-12-06T14:03:11Z");
	check("a page of upstream saved again: the operation", attributes["data-sf-operation"], "resave");
}

{
	const content = await capture({ [OTHER_URL]: { body: UNDATED_UPSTREAM_PAGE } }, { url: OTHER_URL, content: UNDATED_UPSTREAM_PAGE, insertSingleFileComment: true });
	check("an undated page of upstream saved again: the header has no date", "data-sf-saved" in getAttributes(content), false);
}

// the header alone says where and when the page was captured once its comment is gone, and the new
// comment says the same
{
	const first = (await capture(resources, OPTIONS)).replace(/<!--[^]*?-->/, "").replace(/ data-sf-saved="[^"]+"/, " data-sf-saved=\"2020-01-02T03:04:05Z\"");
	const content = await capture({ [OTHER_URL]: { body: first } }, { url: OTHER_URL, content: first, insertSingleFileComment: true });
	const attributes = getAttributes(content);
	const comment = content.substring(content.indexOf("<!--") + 4, content.indexOf("-->"));
	check("saved again without its comment: the URL and the date of the capture", [attributes["data-sf-url"], attributes["data-sf-saved"], attributes["data-sf-operation"]], [PAGE_URL, "2020-01-02T03:04:05Z", "resave"]);
	check("saved again without its comment: the comment gets them", [comment.includes(" url: " + PAGE_URL + " \n"), getSavedDate(comment.split("saved date: ")[1].trim())], [true, "2020-01-02T03:04:05Z"]);
}

{
	const first = (await capture(resources, { ...OPTIONS, removeSavedDate: true })).replace(/<!--[^]*?-->/, "");
	const content = await capture({ [OTHER_URL]: { body: first } }, { url: OTHER_URL, content: first, insertSingleFileComment: true });
	check("an undated page saved again without its comment: still undated", ["data-sf-saved" in getAttributes(content), content.includes("saved date:")], [false, false]);
}

// a header of another version is replaced, with the attributes this version does not know, and
// none of its facts are taken for those of this version
{
	const first = (await capture(resources, OPTIONS)).replace("data-sf-header=\"1\"", "data-sf-header=\"2\" data-sf-later=\"x\"").replace("data-sf-scope=\"page\"", "data-sf-scope=\"other\"").replace(/<!--[^]*?-->/, "");
	const content = await capture({ [OTHER_URL]: { body: first } }, { url: OTHER_URL, content: first, insertSingleFileComment: true });
	const attributes = getAttributes(content);
	check("a header of a later version saved again", [attributes["data-sf-header"], attributes["data-sf-operation"], attributes["data-sf-scope"], attributes["data-sf-later"], attributes["data-sf-url"]], ["1", "resave", undefined, undefined, OTHER_URL]);
}

{
	const page = "<!DOCTYPE html><html data-sf-theme=\"dark\" title=\"a > b\"><head></head><body><p>one</p></body></html>";
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	check("without the comment: an attribute of the page which only looks like the header stays", content.includes("<html data-sf-theme=\"dark\" title=\"a &gt; b\">"), true);
	const withHeader = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, insertSingleFileComment: true });
	check("an attribute of the root with a \">\": the root start tag still ends at its first one", [withHeader.match(ROOT_START_TAG_PATTERN)[0].endsWith(" title=\"a &gt; b\">"), getAttributes(withHeader).title], [true, "a > b"]);
}

// a root start tag which a reader cannot reach, behind a doctype of a kilobyte, gets the header
// without the checksum, and not two attributes of zeros
{
	const page = "<!DOCTYPE html SYSTEM \"" + "x".repeat(1100) + "\"><html><head></head><body></body></html>";
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, insertSingleFileComment: true });
	check("an overlong doctype: the header without the checksum", [content.includes("<html data-sf-header=\"1\" "), content.includes("data-sf-crc32"), getChecksumStatus(encoder.encode(content))], [true, false, "none"]);
}

{
	const content = await capture({ [OTHER_URL]: { body: UNDATED_UPSTREAM_PAGE } }, { url: OTHER_URL, content: UNDATED_UPSTREAM_PAGE, insertSingleFileComment: true });
	check("an undated page of upstream saved again: its comment gets no date", content.includes("saved date:"), false);
}

{
	const first = await capture(resources, OPTIONS);
	const content = await capture({ [OTHER_URL]: { body: first } }, { url: OTHER_URL, content: first });
	check("saved again without the comment: the header is gone", content.includes("data-sf-"), false);
	check("saved again without the comment: the attributes of the root stay", content.includes("<html lang=\"en\" class=\"a b\">"), true);
}

{
	const content = await capture(resources, { url: PAGE_URL, content: PAGE });
	check("without the comment: no header", content.startsWith("<!DOCTYPE html> <html lang=\"en\" class=\"a b\">"), true);
}

// how many resources the capture fetched for the page and its frames, by what became of them: one
// which is referenced twice is fetched once, and one given as a data URI is not fetched
{
	const STYLESHEET_URL = "https://example.com/style.css";
	const IMAGE_URL = "https://cdn.example.net/picture.png";
	const EMPTY_URL = "https://example.com/empty.png";
	const INSECURE_URL = "http://example.com/insecure.css";
	const UNREACHABLE_URL = "https://example.com/unreachable.png";
	const MISSING_SCRIPT_URL = "https://example.com/missing.js";
	const FRAME_URL = "https://example.com/frame.html";
	const FRAME_SCRIPT_URL = "https://example.com/frame.js";
	const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
	const RESOURCES_PAGE = html(
		"<link rel=\"stylesheet\" href=\"" + STYLESHEET_URL + "\"><link rel=\"stylesheet\" href=\"" + INSECURE_URL + "\">" +
		"<img src=\"" + IMAGE_URL + "\"><img src=\"" + IMAGE_URL + "\"><img src=\"" + EMPTY_URL + "\"><img src=\"" + UNREACHABLE_URL + "\">" +
		"<img src=\"data:image/gif;base64,R0lGODlhAQABAAAAACw=\">" +
		"<script src=\"" + MISSING_SCRIPT_URL + "\"></script>" +
		"<iframe src=\"" + FRAME_URL + "\" " + WIN_ID_ATTRIBUTE_NAME + "=\"0.1\"></iframe>");
	const FRAME_PAGE = html("<script src=\"" + FRAME_SCRIPT_URL + "\"></script>");
	const pageResources = {
		[STYLESHEET_URL]: { body: "body{color:red}", contentType: "text/css" },
		[IMAGE_URL]: { body: IMAGE, contentType: "image/png" },
		[EMPTY_URL]: { body: "", contentType: "image/png", status: 404 },
		[INSECURE_URL]: { body: "body{color:blue}", contentType: "text/css" },
		[UNREACHABLE_URL]: { onRequest: () => { throw new TypeError("Failed to fetch"); } },
		[FRAME_SCRIPT_URL]: { body: "console.log(1)", contentType: "text/javascript" }
	};
	const options = { url: PAGE_URL, content: RESOURCES_PAGE, frames: [frameData("0.1", FRAME_URL, FRAME_PAGE)], blockScripts: false, blockMixedContent: true, removeUnusedStyles: false, insertSingleFileComment: true };
	const content = await capture(pageResources, options);
	const attributes = getAttributes(content);
	check("the resources: their counts, of the page and its frame", [attributes["data-sf-resources-embedded"], attributes["data-sf-resources-failed"], attributes["data-sf-resources-blocked"], attributes["data-sf-resources-rejected"], attributes["data-sf-resources-oversized"]], ["3", "1", "1", "2", "0"]);
	check("the resources: the counts come before the browser", Object.keys(attributes).slice(7, 12), ["data-sf-resources-embedded", "data-sf-resources-failed", "data-sf-resources-blocked", "data-sf-resources-rejected", "data-sf-resources-oversized"]);
	const smallContent = await capture(pageResources, { ...options, maxResourceSizeEnabled: true, maxResourceSize: 0.000001 });
	check("the resources: those over the maximum size", getAttributes(smallContent)["data-sf-resources-oversized"], "3");
	const savedAgain = await capture({}, { url: OTHER_URL, content, insertSingleFileComment: true });
	const savedAgainAttributes = getAttributes(savedAgain);
	check("the resources: saved again, the counts of the capture stay", [savedAgainAttributes["data-sf-resources-embedded"], savedAgainAttributes["data-sf-resources-failed"], savedAgainAttributes["data-sf-resources-rejected"]], ["3", "1", "2"]);
}

// A self-extracting archive is a page too: the root start tag of its wrapper shows the CRC-32 of the
// whole file, ZIP data included. The page inside has its own, which is also the CRC-32 its ZIP
// entry records. A ZIP file has no root start tag to hold one.
{
	const pageData = await capturePageData(resources, { ...OPTIONS, compressContent: true, selfExtractingArchive: true });
	const data = new Uint8Array(pageData.content as number[]);
	check("a self-extracting archive: its root start tag", /^<!DOCTYPE html><html data-sf-crc32="[0-9a-f]{8}" data-sf-crc32-filler="[0-7]{12}" data-sfz><meta charset=utf-8>/.test(new TextDecoder().decode(data.subarray(0, 200))), true);
	check("a self-extracting archive: the status of the file", getChecksumStatus(data), "ok");
	data[data.length - 100] ^= 1;
	check("a self-extracting archive: with a changed byte in its ZIP data", getChecksumStatus(data), "mismatch");
	const archivePageData = await captureArchive(resources, OPTIONS);
	check("a self-extracting archive: the status of the page inside", getChecksumStatus(encoder.encode(archivePageData.content)), "ok");
	const zipPageData = await capturePageData(resources, { ...OPTIONS, compressContent: true, selfExtractingArchive: false });
	check("a ZIP file: no checksum", getChecksumStatus(new Uint8Array(zipPageData.content as number[])), "none");
}

// the editor serializes the page it shows: its helper writes the header from the one the page had
// and from the comment, whose infobar text the editor can change, and fills the checksum
{
	const first = await capture(resources, { ...OPTIONS, infobarTemplate: "old note", applicationVersion: "1.0.0", applicationCommit: "1".repeat(40) });
	const doc = new globalThis.DOMParser().parseFromString(first, "text/html");
	editorHelper.updateInfobarContent(doc, " new --> note ");
	editorHelper.updateHeader(doc, { operation: "editor", extension: "2.0.0", "extension-commit": "", "core-commit": "2".repeat(40) });
	const content = editorHelper.setChecksum(editorHelper.serialize(doc) + "<script>/* notes */</script>");
	const attributes = getAttributes(content);
	check("edited: the facts of the header", Object.keys(attributes), ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-url", "data-sf-saved", "data-sf-info", "data-sf-scope", "data-sf-operation", "data-sf-extension", "data-sf-core-commit", "data-sf-resources-embedded", "data-sf-resources-failed", "data-sf-resources-blocked", "data-sf-resources-rejected", "data-sf-resources-oversized", "lang", "class"]);
	check("edited: the operation and the builds of the editor", [attributes["data-sf-operation"], attributes["data-sf-extension"], attributes["data-sf-core-commit"]], ["editor", "2.0.0", "2".repeat(40)]);
	check("edited: the infobar text as typed, without the spaces around it", attributes["data-sf-info"], "new --> note");
	check("edited: the URL, the date and the scope of the capture", [attributes["data-sf-url"], attributes["data-sf-saved"], attributes["data-sf-scope"]], [PAGE_URL, getAttributes(first)["data-sf-saved"], "page"]);
	check("edited: the checksum covers what follows the page", getChecksum(content), attributes["data-sf-crc32"]);
}

{
	const doc = new globalThis.DOMParser().parseFromString(UPSTREAM_PAGE, "text/html");
	editorHelper.updateHeader(doc, { operation: "editor" });
	const attributes = getAttributes(editorHelper.setChecksum(editorHelper.serialize(doc)));
	check("a page of upstream edited: the header comes from its comment", [attributes["data-sf-header"], attributes["data-sf-url"], attributes["data-sf-saved"], attributes["data-sf-operation"], attributes["data-sf-scope"]], ["1", "https://example.com/first.html", "2026-12-06T14:03:11Z", "editor", undefined]);
}

{
	const doc = new globalThis.DOMParser().parseFromString(PAGE, "text/html");
	editorHelper.updateHeader(doc, { operation: "editor" });
	const content = editorHelper.setChecksum(editorHelper.serialize(doc));
	check("a page without a comment edited: a header all the same", Object.keys(getAttributes(content)), ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-operation", "lang", "class"]);
	check("a page without a comment edited: the checksum holds", getChecksum(content), getAttributes(content)["data-sf-crc32"]);
}

{
	const doc = new globalThis.DOMParser().parseFromString("<!DOCTYPE html><html><!-- made with SingleFile --><head></head><body></body></html>", "text/html");
	editorHelper.updateHeader(doc, { operation: "editor" });
	check("a page whose first comment only names SingleFile, edited: a header all the same", Object.keys(getAttributes(editorHelper.serialize(doc))), ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-operation"]);
}

const BROWSERS: [string, string][] = [
	["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox 146"],
	["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36", "Chrome 152"],
	["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0", "Edge 152"],
	["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 OPR/136.0.0.0", "Opera 136"],
	["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15", "Safari 26"],
	["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36", "Chrome 158"],
	["curl/8.0", undefined]
];
BROWSERS.forEach(([userAgent, browser]) => check("the browser of " + userAgent, getBrowser({ navigator: { userAgent } } as Window), browser));
check("the viewport", getViewport({ innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2 } as Window), "1280x720@2");
check("the viewport of a zoomed page", getViewport({ innerWidth: 1164, innerHeight: 655, devicePixelRatio: 1.100000023841858 } as Window), "1164x655@1.1");
check("the viewport of a window without one", getViewport({} as Window), undefined);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getAttributes(content: string): Record<string, string> {
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	return Object.fromEntries(Array.from(doc.documentElement.attributes).map(attribute => [attribute.name, attribute.value]));
}

function getChecksum(content: string): string {
	return crc32(encoder.encode(content)).toString(16).padStart(8, "0");
}

function check<T>(label: string, actual: T, expected: T): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

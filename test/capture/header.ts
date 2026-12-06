import { crc32 } from "node:zlib";
import { capture, html } from "./common.ts";

// A saved page says what it is in data-sf-* attributes at the start of its root start tag: the
// CRC-32 of the file and its filler, the version of this header, then one fact per attribute. The
// comment that follows stays as upstream writes it, since readers outside this project find the URL
// and the date by their place in it, and the header repeats them. A page saved again keeps what was
// true of its capture, and says that it was saved again.
const { getBrowser, getViewport, getSavedDate } = await import("../../core/header.ts");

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
	check("a page: the header comes first, then the attributes the root had", names, ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-url", "data-sf-saved", "data-sf-scope", "data-sf-operation", "lang", "class"]);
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
	check("compressed HTML: the header keeps its quotes", /^<html data-sf-crc32="[0-9a-f]{8}" data-sf-crc32-filler="[0-7]{12}" data-sf-header="1" data-sf-url="[^"]+" data-sf-saved="[^"]+" data-sf-scope="page" data-sf-operation="capture" lang=en class="a b">$/.test(rootStartTag), true);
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
	check("saved again: the facts of the header", Object.keys(attributes), ["data-sf-crc32", "data-sf-crc32-filler", "data-sf-header", "data-sf-url", "data-sf-saved", "data-sf-info", "data-sf-scope", "data-sf-operation", "data-sf-extension", "data-sf-browser", "data-sf-viewport", "lang", "class"]);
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

const BROWSERS: [string, string][] = [
	["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox 146"],
	["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36", "Chrome 152"],
	["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0", "Edge 152"],
	["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 OPR/136.0.0.0", "Opera 136"],
	["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15", "Safari 26"],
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

// Model-output: Claude Fable 5.1
import { Window } from "npm:happy-dom@20.14.5";

import { capture, frameData, helper, WIN_ID_ATTRIBUTE_NAME } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const FRAME_URL = "https://example.com/frame.html";
const STYLESHEET = helper.STYLESHEET_ATTRIBUTE_NAME;
const SHADOW_ROOT = helper.SHADOW_ROOT_ATTRIBUTE_NAME;

// Dark Reader adds its theme to the live page: style elements of class "darkreader" (one empty one
// after each stylesheet, filled through the CSSOM, which the capture records by index), a meta
// element naming its instance, data-darkreader-* attributes on the root and on elements with inline
// styles, --darkreader-* custom properties in their style attributes, in filter mode an SVG filter,
// and an adopted stylesheet of its own after each one of the page, opening with a rule naming it,
// as does the one it adopts in the shadow root of a PDF viewer. The one thing it edits in place, the
// content of the theme-color meta, the fork beside this repository keeps in a data-darkreader-*
// attribute. A frame gets all of it again from its own Dark Reader. The lock meta is what a site
// writes to opt out of the theme, so it is the site's own, as is an element the page names
// "darkreader". Each piece of the theme has a color of its own, so that each check tells its own.
const DARK_READER_ADOPTED = "#__darkreader__adoptedOverride { }\np { color: #ff6a6a; }\n";
const DARK_READER_PDF_ADOPTED = "#__darkreader__pdf { }\n[type=\"application/pdf\"] { filter: invert(1) contrast(0.9); }\n";
const PAGE_ADOPTED = "p { font-weight: bold; }\n";
const DARK_READER_SHADOW_ADOPTED = "#__darkreader__adoptedOverride { }\nb { color: #8ab4f8; }\n";
const PAGE_SHADOW_ADOPTED = "b { font-style: italic; }\n";
const stylesheets = [];
stylesheets[2] = "p { color: #ff6a6a; }";
stylesheets[3] = "div { background-color: #181a1b; }";
const page = `<!DOCTYPE html><html data-darkreader-mode="dynamic" data-darkreader-scheme="dark"><head>
<meta name="darkreader" content="7a1f">
<meta name="darkreader-lock">
<meta name="theme-color" content="#0b0c0d" data-darkreader-original-content="#ffffff">
<style class="darkreader darkreader--fallback" media="screen">html, body { background-color: #181a1b !important; }</style>
<style>p { color: red; }</style>
<style class="darkreader darkreader--sync" media="screen" ${STYLESHEET}="2"></style>
</head><body>
<p style="color: red; --darkreader-inline-color: #ff6a6a;" data-darkreader-inline-color="">text</p>
<div style="background-color: white; --darkreader-inline-bgcolor: #181a1b; --darkreader-inline-bgimage: url(&quot;data:image/svg+xml;base64,PHN2Zy8+&quot;);" data-darkreader-inline-bgcolor="" data-darkreader-inline-bgimage="">box</div>
<svg><rect fill="#fff" style="--darkreader-inline-fill: #000;" data-darkreader-inline-fill=""></rect></svg>
<svg id="dark-reader-svg" style="height: 0; width: 0;"><filter id="dark-reader-filter"><feColorMatrix type="matrix" values="1 0 0 0 0"></feColorMatrix></filter></svg>
<span id="host" ${SHADOW_ROOT}="0">light</span>
<div class="darkreader">the page's own</div>
<iframe ${WIN_ID_ATTRIBUTE_NAME}="0.1"></iframe>
<div class="darkreader darkreader-style-container" style="display: none;"><style class="darkreader darkreader--sync" media="screen" ${STYLESHEET}="3"></style></div>
</body></html>`;
const framePage = `<!DOCTYPE html><html data-darkreader-mode="dynamic"><head><meta name="darkreader" content="7a1f"><style class="darkreader darkreader--fallback" media="screen">html { background-color: #202324 !important; }</style></head><body><p style="color: red; --darkreader-inline-color: #ff6a6a;" data-darkreader-inline-color="">frame</p></body></html>`;
const options = {
	url: PAGE_URL,
	content: page,
	stylesheets,
	adoptedStyleSheets: [DARK_READER_ADOPTED, PAGE_ADOPTED],
	shadowRoots: [{ mode: "open", content: "<b>shadow</b>", adoptedStyleSheets: [DARK_READER_SHADOW_ADOPTED, undefined, PAGE_SHADOW_ADOPTED, DARK_READER_PDF_ADOPTED] }],
	frames: [{ ...frameData("0.1", FRAME_URL, framePage), adoptedStyleSheets: [DARK_READER_ADOPTED] }]
};

let failed = false;

// With the option on, the saved page is the page as it is without the extension. The theme's
// elements inside a shadow root are reached the same way once the root is in the page, but happy-dom
// puts what core appends to a <template> where no query looks (see nesting-repair.ts), so only the
// adopted stylesheets of the root are checked here. The undefined among them is what a page's
// replaceSync(undefined) leaves in the data, and it has to pass through as before.
{
	const content = await capture({ [PAGE_URL]: { body: page }, [FRAME_URL]: { body: framePage } }, { ...options, removeDarkReader: true });
	check("nothing of the theme is left", /dark-?reader/.test(content.replace(/darkreader-lock|class="darkreader"/g, "")), false);
	check("the lock meta of the site stays", content.includes("darkreader-lock"), true);
	check("an element the page names darkreader stays", content.includes("the page's own"), true);
	check("the page's stylesheet stays", /p\s*{\s*color:\s*red;?\s*}/.test(content), true);
	check("the page's adopted stylesheet stays", /font-weight:\s*bold/.test(content), true);
	check("the theme's adopted stylesheet goes", content.includes("#ff6a6a"), false);
	check("the content the theme edited in place is put back", content.includes("<meta name=\"theme-color\" content=\"#ffffff\">") && !content.includes("#0b0c0d"), true);
	check("the page's shadow adopted stylesheet stays", /font-style:\s*italic/.test(content), true);
	check("the theme's shadow adopted stylesheet goes", content.includes("#8ab4f8"), false);
	check("the theme's PDF stylesheet goes", content.includes("invert(1)"), false);
	check("the theme's stylesheet of the page's stylesheet goes", content.includes("#181a1b"), false);
	check("an inline style keeps the page's declarations", /<p style="?color:\s?red;?"?>/.test(content), true);
	check("a declaration whose value holds a semicolon goes whole", content.includes("base64"), false);
	check("a style attribute the theme alone filled goes", /<rect fill="#fff">/.test(content), true);
	check("the frame keeps its content", content.includes("frame</p>"), true);
	check("the frame's theme goes", content.includes("#202324"), false);
}

// With the option off, the theme is saved as seen, the way every other extension's additions are.
{
	const content = await capture({ [PAGE_URL]: { body: page }, [FRAME_URL]: { body: framePage } }, { ...options, removeDarkReader: false });
	check("off: the theme's elements stay", content.includes("darkreader--sync"), true);
	check("off: the theme's inline declarations stay", content.includes("--darkreader-inline-color"), true);
	check("off: the theme's adopted stylesheets stay", content.includes("#__darkreader__adoptedOverride"), true);
	check("off: the frame's theme stays", content.includes("#202324"), true);
	check("off: the content the theme edited stays edited", content.includes("content=\"#0b0c0d\" data-darkreader-original-content=\"#ffffff\""), true);
}

// The live page is measured with the theme's stylesheets switched off, so that what is read from
// the rendering (hidden elements, used fonts, the color behind a canvas) is the page's own; a sheet
// that is off is also not recorded, which is what shows here. They are on again when it returns.
{
	const window = new Window({ url: PAGE_URL });
	const document = window.document;
	globalThis.HTMLElement = window.HTMLElement as any;
	globalThis.SVGElement = window.SVGElement as any;
	document.head.innerHTML = "<style>.a{color:red}</style><style class=\"darkreader darkreader--sync\" media=\"screen\"></style>";
	const sheet = document.head.querySelectorAll("style")[1].sheet;
	sheet.insertRule(".a{color:#ff6a6a}", 0);
	const docData = helper.preProcessDoc(document as any, window as any, { removeDarkReader: true });
	check("the theme's stylesheet is not recorded", docData.stylesheets.some(cssText => cssText && cssText.includes("#ff6a6a")), false);
	check("and is on again afterwards", sheet.disabled, false);
	helper.postProcessDoc(document as any, docData.markedElements, docData.invalidElements);
	const controlData = helper.preProcessDoc(document as any, window as any, {});
	check("control: without the option it is recorded", controlData.stylesheets.some(cssText => cssText && cssText.includes("#ff6a6a")), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

// Model-output: Claude Fable 5.1
import { capture, helper } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const STYLESHEET = helper.STYLESHEET_ATTRIBUTE_NAME;
const SHADOW_ROOT = helper.SHADOW_ROOT_ATTRIBUTE_NAME;

// Dark Reader adds its theme to the live page: style elements of class "darkreader" (one empty one
// after each stylesheet, filled through the CSSOM, which the capture records by index), a meta
// element naming its instance, data-darkreader-* attributes on the root and on elements with inline
// styles, --darkreader-* custom properties in their style attributes, in filter mode an SVG filter,
// and an adopted stylesheet of its own after each one of the page, opening with a rule naming it.
// The lock meta is what a site writes to opt out of the theme, so it is the site's own.
const DARK_READER_ADOPTED = "#__darkreader__adoptedOverride { }\np { color: #ff6a6a; }\n";
const PAGE_ADOPTED = "p { font-weight: bold; }\n";
const DARK_READER_SHADOW_ADOPTED = "#__darkreader__adoptedOverride { }\nb { color: #8ab4f8; }\n";
const PAGE_SHADOW_ADOPTED = "b { font-style: italic; }\n";
const stylesheets = [];
stylesheets[2] = "p { color: #ff6a6a; }";
stylesheets[3] = "div { background-color: #181a1b; }";
const page = `<!DOCTYPE html><html data-darkreader-mode="dynamic" data-darkreader-scheme="dark"><head>
<meta name="darkreader" content="7a1f">
<meta name="darkreader-lock">
<style class="darkreader darkreader--fallback" media="screen">html, body { background-color: #181a1b !important; }</style>
<style>p { color: red; }</style>
<style class="darkreader darkreader--sync" media="screen" ${STYLESHEET}="2"></style>
</head><body>
<p style="color: red; --darkreader-inline-color: #ff6a6a;" data-darkreader-inline-color="">text</p>
<div style="background-color: white; --darkreader-inline-bgcolor: #181a1b; --darkreader-inline-bgimage: url(&quot;data:image/svg+xml;base64,PHN2Zy8+&quot;);" data-darkreader-inline-bgcolor="" data-darkreader-inline-bgimage="">box</div>
<svg><rect fill="#fff" style="--darkreader-inline-fill: #000;" data-darkreader-inline-fill=""></rect></svg>
<svg id="dark-reader-svg" style="height: 0; width: 0;"><filter id="dark-reader-filter"><feColorMatrix type="matrix" values="1 0 0 0 0"></feColorMatrix></filter></svg>
<span id="host" ${SHADOW_ROOT}="0">light</span>
<div class="darkreader darkreader-style-container" style="display: none;"><style class="darkreader darkreader--sync" media="screen" ${STYLESHEET}="3"></style></div>
</body></html>`;
const options = {
	url: PAGE_URL,
	content: page,
	stylesheets,
	adoptedStyleSheets: [DARK_READER_ADOPTED, PAGE_ADOPTED],
	shadowRoots: [{ mode: "open", content: "<b>shadow</b>", adoptedStyleSheets: [DARK_READER_SHADOW_ADOPTED, PAGE_SHADOW_ADOPTED] }]
};

let failed = false;

// With the option on, the saved page is the page as it is without the extension. The theme's
// elements inside a shadow root are reached the same way once the root is in the page, but happy-dom
// puts what core appends to a <template> where no query looks (see nesting-repair.ts), so only the
// adopted stylesheets of the root are checked here.
{
	const content = await capture({ [PAGE_URL]: { body: page } }, { ...options, removeDarkReader: true });
	check("nothing of the theme is left", /dark-?reader/.test(content.replace(/darkreader-lock/g, "")), false);
	check("the lock meta of the site stays", content.includes("darkreader-lock"), true);
	check("the page's stylesheet stays", /p\s*{\s*color:\s*red;?\s*}/.test(content), true);
	check("the page's adopted stylesheet stays", /font-weight:\s*bold/.test(content), true);
	check("the theme's adopted stylesheet goes", content.includes("#ff6a6a"), false);
	check("the page's shadow adopted stylesheet stays", /font-style:\s*italic/.test(content), true);
	check("the theme's shadow adopted stylesheet goes", content.includes("#8ab4f8"), false);
	check("the theme's stylesheet of the page's stylesheet goes", content.includes("#181a1b"), false);
	check("an inline style keeps the page's declarations", /<p style="?color:\s?red;?"?>/.test(content), true);
	check("a declaration whose value holds a semicolon goes whole", content.includes("base64"), false);
	check("a style attribute the theme alone filled goes", /<rect fill="#fff">/.test(content), true);
}

// With the option off, the theme is saved as seen, the way every other extension's additions are.
{
	const content = await capture({ [PAGE_URL]: { body: page } }, { ...options, removeDarkReader: false });
	check("off: the theme's elements stay", content.includes("darkreader--sync"), true);
	check("off: the theme's inline declarations stay", content.includes("--darkreader-inline-color"), true);
	check("off: the theme's adopted stylesheets stay", content.includes("#__darkreader__adoptedOverride"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label: string, actual: any, expected: any): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}

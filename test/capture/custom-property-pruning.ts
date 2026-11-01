// Model-output: Claude Opus 5.5
import { capture, html } from "./common.ts";
import type { TestResource } from "./common.ts";
import type { CaptureOptions } from "../../core/types.ts";

const PAGE_URL = "https://example.com/page.html";
const HOST = "https://example.com/icons/";
const IMAGE = new Uint8Array(16).fill(0x21);
// each icon is declared as a custom property under :root, the way linkedin.com declares some 680 of them
const ICONS = {
	used: "read by a rule that matches",
	unused: "read by nothing",
	gone: "read only by a rule that matches nothing",
	base: "read through another custom property",
	inline: "read by a style attribute",
	fallback: "read as the fallback of a var()",
	queried: "read by a rule under a style() container query",
	framed: "read inside a @keyframes rule",
	svg: "read by an SVG presentation attribute"
};
const STYLE = "<style>" +
	":root { " + Object.keys(ICONS).map(name => "--icon-" + name + ": url(" + HOST + name + ".png);").join(" ") + " --alias: var(--icon-base); --flag: true; }" +
	".used { background: var(--icon-used) }" +
	".gone { background: var(--icon-gone) }" +
	".aliased { background: var(--alias) }" +
	".fallback { background: var(--missing, var(--icon-fallback)) }" +
	"@container style(--flag: true) { .queried { background: var(--icon-queried) } }" +
	"@keyframes spin { from { background: var(--icon-framed) } }" +
	".spinning { animation: spin 1s }" +
	"</style>";
const PAGE = html(STYLE + "<div class=\"used\"></div><div class=\"aliased\"></div><div class=\"fallback\"></div><div class=\"queried\"></div><div class=\"spinning\"></div><div style=\"background: var(--icon-inline)\"></div><svg viewBox=\"0 0 1 1\"><rect fill=\"var(--icon-svg)\" width=\"1\" height=\"1\"></rect></svg>");

let failed = false;

// With the unused-styles pass on, the two icons nothing reads are neither fetched nor kept, every other
// one is, and the rule that read the "gone" icon is itself gone, which is what made the icon unread.
{
	const { requests, content } = await captureIcons({ removeUnusedStyles: true });
	for (const name of ["used", "base", "inline", "fallback", "queried", "framed", "svg"]) {
		check(`the ${name} icon (${ICONS[name]}) is fetched`, requests[name], 1);
		check(`the ${name} icon is kept`, content.includes("--icon-" + name), true);
	}
	for (const name of ["unused", "gone"]) {
		check(`the ${name} icon (${ICONS[name]}) is not fetched`, requests[name], 0);
		check(`the ${name} icon is removed`, content.includes("--icon-" + name), false);
	}
	check("the rule reading the gone icon was removed as unused", content.includes(".gone"), false);
	check("the alias and the flag are kept", content.includes("--alias") && content.includes("--flag"), true);
}

// The control: with the pass off nothing is pruned, so every icon is fetched.
{
	const { requests, content } = await captureIcons({ removeUnusedStyles: false });
	check("every icon is fetched with the pass off", Object.values(requests).every(count => count == 1), true);
	check("the unused icon is kept with the pass off", content.includes("--icon-unused"), true);
}

// keepUnusedCustomProperties, which the strict runs of the cascade harness set, keeps the pass from
// pruning anything.
{
	const { requests, content } = await captureIcons({ removeUnusedStyles: true, keepUnusedCustomProperties: true });
	check("with keepUnusedCustomProperties, an icon nothing reads is fetched", requests.unused, 1);
	check("and kept", content.includes("--icon-unused"), true);
	check("while the rule reading the gone icon is still removed", content.includes(".gone"), false);
}

// A paint worklet reads the custom properties its inputProperties name, from the computed style, and
// no stylesheet needs to name them anywhere else: on a page whose worklets are recorded, the custom
// properties are left alone.
{
	const worklets = [{ moduleURL: "https://example.com/worklet.js", options: undefined }];
	const { requests, content } = await captureIcons({ removeUnusedStyles: true, worklets }, { "https://example.com/worklet.js": { body: "registerPaint(\"icon\", class { })", contentType: "text/javascript" } });
	check("with a paint worklet, an icon nothing else reads is fetched", requests.unused, 1);
	check("and kept", content.includes("--icon-unused"), true);
}

// A name may be written with escapes, in its declaration or where it is read: what counts is the name
// they stand for, so an escape is part of the name it is in. The pass read a name up to its first
// backslash, and removed the declaration of every escaped name.
{
	const NAMES = [["--a\\:b", "--a\\:b"], ["--a\\.5", "--a\\.5"], ["--\\31 x", "--\\31 x"], ["--caf\\e9", "--café"], ["--thé", "--th\\e9"]];
	const style = "<style>:root { " + NAMES.map(([declared], index) => declared + ": " + index + "px;").join(" ") + " --unused\\:x: 0 }" +
		NAMES.map(([, read], index) => ".n" + index + " { width: var(" + read + ") }").join("") + "</style>";
	const page = html(style + NAMES.map((_name, index) => "<div class=\"n" + index + "\"></div>").join(""));
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true });
	NAMES.forEach(([declared, read], index) => check(`the declaration of ${declared} read as ${read} is kept`, content.includes(declared + ":" + index + "px"), true));
	check("an escaped name nothing reads is removed", content.includes("--unused"), false);
}

// A name ends where a CSS identifier ends, which a non-ASCII space does not do and a comparison
// does, and an SVG attribute may spell var() in capitals: the pass read "--a" for "--a\u00A0b",
// "--n>5" for "--n", and only the attributes holding a lowercase "var(".
{
	const page = html("<style>:root { --a\u00A0b: 1px; --n: 6; --c: red } .w { width: var(--a\u00A0b) } @container style(--n>5) { .w { color: blue } }</style>" +
		"<div class=\"w\"></div><svg viewBox=\"0 0 1 1\"><rect fill=\"VAR(--c)\" width=\"1\" height=\"1\"></rect></svg>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true });
	check("a name with a non-ASCII space in it is read whole", content.includes("--a\u00A0b:1px"), true);
	check("a name ends at a comparison", content.includes("--n:6"), true);
	check("an SVG attribute reads var() in capitals", content.includes("--c:red"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function captureIcons(options: CaptureOptions, otherResources: Record<string, TestResource> = {}): Promise<{ requests: Record<string, number>, content: string }> {
	const requests: Record<string, number> = {};
	const resources: Record<string, TestResource> = { ...otherResources };
	for (const name of Object.keys(ICONS)) {
		requests[name] = 0;
		resources[HOST + name + ".png"] = { body: IMAGE, contentType: "image/png", onRequest: () => requests[name]++ };
	}
	const content = await capture(resources, { url: PAGE_URL, content: PAGE, ...options });
	return { requests, content };
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

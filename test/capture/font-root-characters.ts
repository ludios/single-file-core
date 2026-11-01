// Model-output: Claude Opus 5.5
// preProcessDoc records the characters drawn with each font family, which removeUnusedFonts tests the
// unicode-range of the faces against and removeUnusedGlyphs keeps in the fonts it subsets. Upstream
// 4078513 opened that collection to removeUnusedGlyphs everywhere but in the ::before and ::after of
// the root element, so with removeUnusedGlyphs alone, a glyph only html::before draws was removed. The
// root's pseudo-element is given its computed style here, since happy-dom computes none for it.
import { createWindow } from "./dom.ts";
import type { UsedFontCharactersData } from "../../core/types.ts";

const singleFile = await import("../../single-file.ts");
const { helper } = singleFile;

let failed = false;

const { window, document } = createWindow("https://example.com/page.html");
document.body.innerHTML = "<p>text</p>";
const getComputedStyle = window.getComputedStyle.bind(window);
const rootBeforeStyle = { getPropertyValue: (name: string) => ({ "content": "\"W\"", "font-family": "Root" })[name] || "" } as Partial<CSSStyleDeclaration> as CSSStyleDeclaration;
window.getComputedStyle = (element: Element, pseudoElement?: string) => element == document.documentElement && pseudoElement == ":before" ? rootBeforeStyle : getComputedStyle(element, pseudoElement);

check("with removeUnusedGlyphs alone, the characters of html::before are recorded", drawsW(helper.preProcessDoc(document, window, { removeUnusedGlyphs: true }).usedFontsCharacters), true);
check("control: with removeUnusedFonts, they are too", drawsW(helper.preProcessDoc(document, window, { removeUnusedFonts: true }).usedFontsCharacters), true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function drawsW(usedFontsCharacters: UsedFontCharactersData[]): boolean {
	const codePoint = "W".codePointAt(0);
	return usedFontsCharacters.some(([family, , ranges]) => family == "root" && ranges.some(([from, to]) => from <= codePoint && codePoint <= to));
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

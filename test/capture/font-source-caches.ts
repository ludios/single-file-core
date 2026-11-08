// Font sources can contain megabytes of base64 repeated across faces. Sharing the work of reading
// them must not share mutable per-rule arrays or objects, or leak resource metadata to another save.
// Exercise the common helper directly so allocation counts are deterministic, without timing or GC.
import * as cssTree from "../../vendor/css-tree.js";
import "./dom.ts";
import type { Util } from "../../core/util.ts";
import type { FontSource, ProcessorHelperCommon } from "../../core/lib/processor-helper-common.ts";
import type { ArchiveFonts, InlineFonts, Stylesheets } from "../../core/types.ts";

const { getProcessorHelperCommonClass } = await import("../../core/lib/processor-helper-common.ts");

// the members this suite drives; the base is taken as a constructor of them alone, so that its
// other abstract methods can stay unimplemented
type FontsDetails = ReturnType<ProcessorHelperCommon["createFontsDetailsInfo"]>;
type FontsHelper = Pick<ProcessorHelperCommon, "getPropertyValue" | "getFontKey" | "createFontsDetailsInfo" | "markRepeatedFontFaceRules" | "getFontsDetails" | "removeAlternativeFonts" | "processFontFaceRules">;
const GROUPS = ["medias", "supports", "layers"] as const;

let generated = 0;
const Helper = getProcessorHelperCommonClass({} as Util, {
	...cssTree,
	generate(node: cssTree.CssNode, options?: cssTree.GenerateOptions): string {
		generated++;
		return cssTree.generate(node, options);
	}
}) as unknown as new () => FontsHelper;
const helper = new Helper();
let failed = false;

// Keep the old last-matching-declaration semantics, including malformed values and the IE hack.
{
	const rule = face("font-weight:300;font-weight:500;color:red;font-weight:700\\9");
	generated = 0;
	check("the last non-hack declaration wins", helper.getPropertyValue(rule, "font-weight"), "500");
	check("matching values are generated once each", generated, 3);
	check("an absent property is undefined", helper.getPropertyValue(rule, "src"), undefined);
	check("a hack alone is ignored", helper.getPropertyValue(face("font-weight:700\\9"), "font-weight"), undefined);
	check("an empty block has no value", helper.getPropertyValue(face(""), "src"), undefined);
	const malformed = { type: "Declaration", property: "font-weight", value: { type: "InvalidForTest" } } as unknown as cssTree.Declaration;
	rule.block.children.push(malformed);
	check("a final generation failure clears the previous value", helper.getPropertyValue(rule, "font-weight"), undefined);
	rule.block.children.push({ type: "Declaration", property: "font-weight", value: { type: "Raw", value: "900\\9" } } as cssTree.Declaration);
	check("a skipped hack does not restore a value before a failure", helper.getPropertyValue(rule, "font-weight"), undefined);
	rule.block.children.push({ type: "Declaration", property: "font-weight", value: cssTree.parse("600", { context: "value" }) } as cssTree.Declaration);
	check("a later valid value recovers from a generation failure", helper.getPropertyValue(rule, "font-weight"), "600");
	malformed.property = "unrelated";
	check("an unrelated malformed value is never generated", helper.getPropertyValue(rule, "font-weight"), "600");
}

// Duplicate detection groups by tree, descriptors AND source, and keeps the last matching rule.
// Compare its result with the previous compound-string key algorithm for every nested group.
{
	const details = helper.createFontsDetailsInfo();
	const scopes = new Map<cssTree.Atrule, Element>();
	const shadow = {} as Element;
	const sources = ["url(a.woff2)", "url(b.woff2)", "url(a.woff2)", "url(a.woff2)", undefined, undefined, "local(Test)"];
	function populate(group: FontsDetails): void {
		for (let index = 0; index < sources.length; index++) {
			const rule = face("font-family:Test;" + (sources[index] ? "src:" + sources[index] : ""));
			group.fonts.set(rule, []);
			if (index == 3) scopes.set(rule, shadow);
		}
		group.fonts.set(face("font-family:Other;src:url(a.woff2)"), []);
	}
	populate(details);
	for (const name of GROUPS) {
		const nested = helper.createFontsDetailsInfo();
		populate(nested);
		details[name].set("group", nested);
	}
	helper.markRepeatedFontFaceRules(details, scopes, new Map());
	for (const [name, group] of [["root", details] as const, ...GROUPS.map(groupName => [groupName, details[groupName].get("group")] as const)]) {
		const lastRules = new Map<string, cssTree.Atrule>(), expected = new Set<cssTree.Atrule>();
		group.fonts.forEach((info, rule) => {
			const key = (scopes.has(rule) ? 1 : 0) + " " + helper.getFontKey(rule) + " " + helper.getPropertyValue(rule, "src");
			if (lastRules.has(key)) expected.add(lastRules.get(key));
			lastRules.set(key, rule);
		});
		check(name + ": nested maps preserve compound-key equality", [...group.repeatedFonts].every(rule => expected.has(rule)) && group.repeatedFonts.size == expected.size, true);
		check(name + ": only the earlier equal source and missing source repeat", group.repeatedFonts.size, 2);
	}
}

// The cache holds the source texts of a src; each rule is handed source objects of its own, since
// the later passes fill them in and mark them valid or not.
{
	const source = "url(a.woff2) format(\"woff2\"),local(Test),url(a.woff2) format(\"woff2\")";
	const sheet = parseStylesheet(font("A", source) + "@media print{" + font("B", source) + "}@supports(display:grid){" + font("C", source) + "}@layer test{" + font("D", source) + "}");
	const details = helper.createFontsDetailsInfo(), cache = new Map<string, string[]>();
	helper.getFontsDetails(null, sheet.children, 0, details, cache);
	const arrays = collect(details).map(([, sources]) => sources);
	check("one source-list cache entry spans nested groups", cache.size, 1);
	check("source order and last-duplicate preference are unchanged", arrays[0], [{ src: "url(a.woff2)format(\"woff2\")" }, { src: "local(Test)" }]);
	check("each rule owns its source array", new Set(arrays).size, 4);
	check("each rule owns its source objects", new Set(arrays.flat()).size, 8);
	arrays[0].pop();
	check("editing a rule cannot alter another rule or the cached list", arrays.slice(1).every(sources => sources.length == 2) && [...cache.values()][0]?.length == 2, true);
	arrays[1][0].valid = false;
	check("marking a source of a rule leaves the other rules alone", arrays.slice(2).every(sources => sources[0].valid === undefined), true);
}

// Stop just before source selection, after the real common pass has parsed all sources. The
// content types of the archive's fonts are read once per pass, however many faces name a font.
{
	const payload = "A".repeat(256 * 1024);
	const url = "data:font/woff2;base64," + payload;
	const source = "url(" + url + ") format(\"woff2\") tech(variations)";
	const generatedSource = cssTree.generate(cssTree.parse(source, { context: "value" }));
	const sheet = parseStylesheet(Array.from({ length: 12 }, (_, index) => font("Family" + index, source)).join("") +
		"@media print{" + font("Print", source) + "}@supports(display:grid){" + font("Grid", source) + "}@layer test{" + font("Layer", source) + "}");
	const stylesheets = new Map([[0, { stylesheet: sheet }], [1, { stylesheet: parseStylesheet(font("SecondSheet", source)), mediaText: "screen" }]]) as unknown as Stylesheets;
	let resourceReads = 0, observed: FontSource[] = [];
	const resources: ArchiveFonts = new Map([[0, { name: url, contentType: "font/woff2", content: new Uint8Array() }]]);
	resources.values = function (this: ArchiveFonts) { resourceReads++; return Map.prototype.values.call(this); };
	const observer = new Helper();
	observer.processFontFaceRules = async function (rules, index, details) {
		if (!index) observed.push(...collect(details).map(([, sources]) => sources[0]));
	};
	await observer.removeAlternativeFonts(null, stylesheets, resources, new Map());
	check("the content types are read once across sheets and nested groups", resourceReads, 1);
	check("all sixteen rules receive source details", observed.length, 16);
	check("each rule owns its source-details object", new Set(observed).size, 16);
	check("large source bytes and metadata stay intact", observed.every(info => info.fontUrl == url && info.src == generatedSource && info.format == "woff2" && info.tech == "variations" && info.contentType == "font/woff2"), true);
	observed[0].format = "changed";
	check("mutating one source detail leaves the other rules alone", observed.slice(1).every(info => info.format == "woff2"), true);
	resources.set(0, { name: url, contentType: "application/new-pass", content: new Uint8Array() });
	observed = [];
	await observer.removeAlternativeFonts(null, stylesheets, resources, new Map());
	check("a second pass reads resource metadata again", resourceReads, 2);
	check("neither mutation nor resource metadata leaks between passes", observed.every(info => info.format == "woff2" && info.contentType == "application/new-pass"), true);
	observed = [];
	// the inline mode's fonts map holds the source URLs of each url() node and names no file
	const inlineFonts: InlineFonts = new Map([[{ type: "Url", value: url }, [url]]]);
	await observer.removeAlternativeFonts(null, stylesheets, inlineFonts, new Map());
	check("an inline pass cannot inherit archive content types", observed.length == 16 && observed.every(info => info.contentType === undefined), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function face(declarations: string): cssTree.Atrule & { block: cssTree.Block } {
	return parseStylesheet("@font-face{" + declarations + "}").children.head.data as cssTree.Atrule & { block: cssTree.Block };
}

function font(family: string, source: string): string {
	return "@font-face{font-family:" + family + ";src:" + source + "}";
}

function parseStylesheet(text: string): cssTree.StyleSheet {
	return cssTree.parse(text) as cssTree.StyleSheet;
}

function collect(details: FontsDetails): [cssTree.Atrule, FontSource[]][] {
	return [...details.fonts, ...GROUPS.flatMap(name => [...details[name].values()].flatMap(collect))];
}

function check<T>(label: string, actual: T, expected: T): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label);
	if (!pass) failed = true;
}

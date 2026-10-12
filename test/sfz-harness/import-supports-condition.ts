// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// The archive helper records @import conditions on the URL node for the cascade pass.
// supports() metadata must use @supports syntax, including parentheses around bare declarations.
// test/capture/import-inline-wrapping.ts covers the inline helper, the only one capture() reaches;
// this suite drives the archive class directly.
import * as cssTree from "../../vendor/css-tree.js";
import type { Util } from "../../core/util.ts";

// Frame hooks need these DOM globals when the helper module loads.
globalThis.window = globalThis as any;
globalThis.document = {} as any;
globalThis.Document = class Document { } as any;
globalThis.MutationObserver = class MutationObserver { observe() { } } as any;
const { getProcessorHelperClass } = await import("../../core/lib/processor-helper.ts");

const IMPORT_URL = "https://example.com/imported.css";

const util = {
	EMPTY_RESOURCE: "data:,",
	resolveURL: (url: string, baseURI: string) => new URL(url, baseURI).href,
	removeQuotes: (text: string) => text
};
const ProcessorHelper = getProcessorHelperClass(util as Util);

// Keep the test independent of network access.
class TestProcessorHelper extends ProcessorHelper {
	async getStylesheetContent(resourceURL: string): Promise<any> {
		return { data: "p { color: red }", resourceURL };
	}
}

let failed = false;

check("a supports() declaration is parenthesized", (await importMetadata(" supports(display:grid)")).importedSupportsCondition, "(display:grid)");
check("a supports() condition is passed through", (await importMetadata(" supports((display:grid) or (display:flex))")).importedSupportsCondition, "(display:grid) or (display:flex)");
check("an import without supports() records none", (await importMetadata("")).importedSupportsCondition, undefined);
{
	const urlNode = await importMetadata(" layer(a) supports(display:grid) screen");
	check("the layer, supports and media of one import all come through", [urlNode.importedLayerName, urlNode.importedSupportsCondition, urlNode.importedMediaText], ["a", "(display:grid)", "screen"]);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

// Resolves a stylesheet holding one `@import` of IMPORT_URL with the given clauses after the url, and
// returns the import's url node, which carries the metadata the cascade pass reads.
async function importMetadata(clauses: string): Promise<any> {
	const stylesheets = new Map();
	const stylesheetInfo = { stylesheet: cssTree.parse("@import url(\"" + IMPORT_URL + "\")" + clauses + ";", { context: "stylesheet", parseCustomProperty: true }) };
	const options = { updatedResources: {}, stylesheetReferrers: new Map() };
	const resources = { cssVariables: new Map(), fonts: new Map(), worklets: new Map(), stylesheets: new Map(), scripts: new Map(), images: new Map(), frames: new Map() };
	await new TestProcessorHelper().resolveImportURLs(stylesheetInfo, "https://example.com/", options, { textContent: "" } as any, resources, stylesheets);
	const keys = Array.from(stylesheets.keys());
	if (keys.length != 1) {
		throw new Error("expected one import, got " + keys.length);
	}
	return keys[0].urlNode;
}

function check(label: string, actual: any, expected: any): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

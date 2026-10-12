// Model-output: Claude Fable 5.1
// The archive helper keeps an `@import` as a reference to the imported file, so the conditions it
// carries stay in the statement for the browser; the cascade pass still needs them, and reads them
// from the metadata `resolveImportURLs` leaves on the import's url node. The supports condition
// there was looked up as a "Supports" node, which css-tree never produces for an `@import` (the
// clause is a Function named "supports"), so an import guarded by a feature query went into the
// cascade computation as unconditional. test/capture/import-inline-wrapping.ts covers the same
// defect on the inline path, which rewrites the import as text; this one drives the archive class,
// which capture() never reaches.
import * as cssTree from "../../vendor/css-tree.js";

// helper.ts reaches the frame hooks, which install themselves against window and document as they are
// evaluated: the stubs go in before the dynamic import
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
const ProcessorHelper = getProcessorHelperClass(util);

// the fetch is the only step that leaves the module; the imported sheet is handed back directly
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

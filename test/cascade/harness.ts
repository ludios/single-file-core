// Model-output: Claude Fable 5.1
// Model-output: Claude Opus 5.5
// The round trip the suites in this directory are built on: a page is loaded in Chrome, measured,
// saved by the real capture pipeline running inside that page, the saved page is reopened in a
// second tab and measured again, and the two measurements are compared. The browser is the oracle:
// the pass under test decides which declarations win the cascade, and any disagreement with the
// browser's own cascade is a change the reader of the saved page would see.
//
// The comparison is of computed styles, so it catches a dropped declaration, a selector the saved
// DOM no longer matches, a layer or scope ranked wrongly, a fallback value removed, a conditional
// rule lost, and the hidden elements whose removal changes what a sibling selector matches, with
// no model of the cascade in the test. The boxes are compared too, so whitespace or a font the
// capture changed shows up as well.
import { launchChrome, Browser, Tab } from "./chrome.ts";
import { startServer, Server, contentTypeOf } from "./server.ts";
import { installCascadeProbe } from "./probe.ts";
import type { Entry, Detail } from "./probe.ts";

// The extension's defaults (../SingleFile/src/core/bg/config.js) for everything the pipeline reads,
// with deferred content off because it waits for an idle period, the infobar off because it is not
// the page, and the favicon off because there is none to fetch.
const DEFAULT_OPTIONS = {
	removeHiddenElements: false,
	removedElementsSelector: "",
	removeUnusedStyles: true,
	removeUnusedFonts: true,
	removeFrames: false,
	compressHTML: false,
	loadDeferredContent: false,
	removeAlternativeFonts: true,
	removeAlternativeMedias: true,
	removeAlternativeImages: true,
	saveRawPage: false,
	blockScripts: true,
	blockVideos: true,
	blockAudios: true,
	blockImages: false,
	blockStylesheets: false,
	blockFonts: false,
	insertMetaCSP: true,
	insertCanonicalLink: true,
	saveFavicon: false,
	displayInfobar: false,
	includeInfobar: false,
	insertSingleFileComment: true,
	moveStylesInHead: false,
	networkTimeout: 0,
	maxResourceSizeEnabled: false,
	compressContent: false,
	saveOriginalURLs: false,
	resolveFragmentIdentifierURLs: false,
	// unlike the extension, which prunes them: a custom property nothing reads in CSS can be what a
	// test reads, as WPT's result markers are, so the strict runs keep and compare every one
	keepUnusedCustomProperties: true
};

const PROBE_SCRIPT = "(" + installCascadeProbe.toString() + ")()";

// the passes that rewrite the page, each an option a round trip can be rerun without
const BLAMABLE_PASSES = ["removeUnusedStyles", "compressHTML", "removeHiddenElements", "removeUnusedFonts", "removeAlternativeFonts", "removeAlternativeMedias", "removeAlternativeImages"];

// the defaults with every one of these passes on, those the extension leaves off included, and the
// unused custom properties pruned as the extension does. A custom property is then compared through
// what reads it alone: a pruned one is gone, or takes the value it inherits, and one something reads
// changes the property that reads it
const ALL_PASSES_OPTIONS = { ...DEFAULT_OPTIONS, ...Object.fromEntries(BLAMABLE_PASSES.map(pass => [pass, true])), keepUnusedCustomProperties: false };

// a difference that is a consequence of another is listed after it
const KIND_ORDER = { removed: 0, added: 1, style: 2, rect: 3 };
const LISTED_PROPERTIES = 6;

interface Fixture {
	name: string;
	// the page, served as index.html next to the files
	html?: string;
	// files the page refers to by relative URL: stylesheets, fonts, images
	files?: Record<string, string | Uint8Array>;
	// a page already served, such as one of a mounted corpus, instead of html
	url?: string;
	// an expression evaluated, and awaited, in the loaded page before it is measured, for a page
	// whose scripts are still changing it after its load event
	settle?: string;
}

interface PropertyDifference {
	name: string;
	before: string;
	after: string;
}

interface Difference {
	// "#id tag" of the element, as the probe numbered it
	element: string;
	kind: "removed" | "added" | "style" | "rect";
	pseudo?: string;
	before?: string;
	after?: string;
	properties?: PropertyDifference[];
}

interface RoundTripResult {
	differences: Difference[];
	// the directory holding the page, its files and the saved page, written when they differ and
	// the caller asked for it
	artifacts?: string;
	// the page was still changing while it was saved, so nothing was compared
	unstable?: boolean;
}

interface TabPair {
	capturer: Tab;
	viewer: Tab;
}

export { Harness, DEFAULT_OPTIONS, ALL_PASSES_OPTIONS, formatDifferences };
export type { Fixture, Difference, RoundTripResult };

// Bundles an entry point, named relative to this file, into one classic script.
async function bundle(entry: string): Promise<string> {
	const path = new URL(entry, import.meta.url).pathname;
	const { code, stdout, stderr } = await new Deno.Command(Deno.execPath(), {
		args: ["bundle", "--format", "iife", "--no-config", path],
		stdout: "piped",
		stderr: "piped"
	}).output();
	if (code !== 0) {
		throw new Error("deno bundle failed:\n" + new TextDecoder().decode(stderr));
	}
	return new TextDecoder().decode(stdout);
}

// Asks both pages for the style whose hashes differed, property by property.
async function compareProperties(id: string, pseudo: string, pair: TabPair): Promise<PropertyDifference[]> {
	const expression = "__cascade.detail(" + JSON.stringify(id) + ", " + JSON.stringify(pseudo) + ")";
	const [before, after]: Detail[] = await Promise.all([pair.capturer.evaluate(expression), pair.viewer.evaluate(expression)]);
	const names = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
	return [...names].filter(name => (before || {})[name] !== (after || {})[name]).map(name => ({ name, before: (before || {})[name], after: (after || {})[name] }));
}

// The differences between the two measurements: elements that rendered and are gone, elements that
// appeared, styles that changed, boxes that moved, leaving out the custom properties when the unused
// ones were pruned.
async function compare(before: Entry[], after: Entry[], pair: TabPair, customPropertiesPruned: boolean): Promise<Difference[]> {
	const differences: Difference[] = [];
	const afterById = new Map(after.map(entry => [entry.id, entry]));
	const beforeIds = new Set(before.map(entry => entry.id));
	for (const entry of before) {
		const label = "#" + entry.id + " " + entry.tag;
		const other = afterById.get(entry.id);
		if (!other) {
			if (!entry.hidden) {
				differences.push({ element: label, kind: "removed" });
			}
			continue;
		}
		if (entry.hidden) {
			if (!other.hidden) {
				differences.push({ element: label, kind: "style", before: "hidden", after: "displayed" });
			}
			continue;
		}
		if (other.hidden) {
			differences.push({ element: label, kind: "style", before: "displayed", after: "hidden" });
			continue;
		}
		const pseudos = new Set([...Object.keys(entry.styles), ...Object.keys(other.styles)]);
		for (const pseudo of pseudos) {
			if (entry.styles[pseudo] !== other.styles[pseudo]) {
				const difference: Difference = { element: label, kind: "style", pseudo, before: entry.styles[pseudo], after: other.styles[pseudo] };
				if (entry.styles[pseudo] && other.styles[pseudo]) {
					const properties = await compareProperties(entry.id, pseudo, pair);
					difference.properties = customPropertiesPruned ? properties.filter(property => !property.name.startsWith("--")) : properties;
					if (properties.length && !difference.properties.length) {
						continue;
					}
				}
				differences.push(difference);
			}
		}
		if (entry.rect.join() !== other.rect.join()) {
			differences.push({ element: label, kind: "rect", before: entry.rect.join(" "), after: other.rect.join(" ") });
		}
	}
	for (const entry of after) {
		if (!beforeIds.has(entry.id) && !entry.hidden) {
			differences.push({ element: "#" + entry.id + " " + entry.tag, kind: "added" });
		}
	}
	return differences;
}

// Writes the page as served, with its files, and the saved page, for a look in a browser. A page
// that was only a URL is written as its live DOM, doctype included so that it reopens in the same
// mode.
async function writeArtifacts(fixture: Fixture, savedPage: string, capturer: Tab): Promise<string> {
	const directory = await Deno.makeTempDir({ prefix: "cascade-" + fixture.name.replace(/[^\w.-]+/g, "_").substring(0, 60) + "-" });
	const original = fixture.html !== undefined ? fixture.html : await capturer.evaluate(
		"(document.doctype ? \"<!DOCTYPE \" + document.doctype.name + \">\" : \"\") + document.documentElement.outerHTML");
	await Deno.writeTextFile(directory + "/before.html", original);
	await Deno.writeTextFile(directory + "/after.html", savedPage);
	for (const [name, body] of Object.entries(fixture.files || {})) {
		await (typeof body === "string" ? Deno.writeTextFile(directory + "/" + name, body) : Deno.writeFile(directory + "/" + name, body));
	}
	return directory;
}

// One line per difference, causes before consequences: a removed element before the boxes that
// moved because of it, an element's own style before the pseudo-elements that inherit from it, and
// the first few properties of a style, since a changed color changes every property that takes
// currentColor with it.
function formatDifferences(differences: Difference[]): string {
	const styledElements = new Set(differences.filter(difference => difference.kind === "style" && !difference.pseudo).map(difference => difference.element));
	const lines = differences
		.toSorted((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
		.filter(difference => !(difference.pseudo === "::first-line" || difference.pseudo === "::first-letter") || !styledElements.has(difference.element))
		.map(difference => {
			const where = difference.element + (difference.pseudo || "");
			switch (difference.kind) {
				case "removed": return where + " was removed although it rendered";
				case "added": return where + " appeared";
				case "rect": return where + " moved: " + difference.before + " -> " + difference.after;
				default: {
					const properties = difference.properties || [];
					if (!properties.length) {
						return where + " style: " + difference.before + " -> " + difference.after;
					}
					const listed = properties.slice(0, LISTED_PROPERTIES).map(property => where + " " + property.name + ": " + property.before + " -> " + property.after);
					if (properties.length > LISTED_PROPERTIES) {
						listed.push(where + " and " + (properties.length - LISTED_PROPERTIES) + " more properties");
					}
					return listed.join("\n");
				}
			}
		});
	return lines.join("\n");
}

class Harness {
	#browser: Browser;
	#server: Server;
	#freePairs: TabPair[];
	#waiters: ((pair: TabPair) => void)[] = [];
	#nextPage = 0;

	private constructor(browser: Browser, server: Server, pairs: TabPair[]) {
		this.#browser = browser;
		this.#server = server;
		this.#freePairs = pairs;
	}

	// Starts Chrome and the server, and opens `tabs` pairs of tabs so that as many round trips run
	// at once. The page gets what the extension gives it: the page-world hooks, which run before the
	// page's own scripts and record what the capture asks them for, and the core itself. Both are
	// bundled here, once per process, before Chrome starts, so that a bundle that fails leaves no
	// browser behind.
	static async start({ tabs = 1 } = {}): Promise<Harness> {
		const [hooks, core] = await Promise.all([bundle("../../single-file-hooks-frames.ts"), bundle("page-entry.ts")]);
		const browser = await launchChrome();
		try {
			const server = startServer();
			const pairs = await Promise.all(Array.from({ length: tabs }, async () => {
				const [capturer, viewer] = await Promise.all([browser.newTab(), browser.newTab()]);
				await capturer.addInitScript(hooks);
				await capturer.addInitScript(core);
				await capturer.addInitScript(PROBE_SCRIPT);
				await viewer.addInitScript(PROBE_SCRIPT);
				return { capturer, viewer };
			}));
			return new Harness(browser, server, pairs);
		} catch (error) {
			await browser.close();
			throw error;
		}
	}

	get origin(): string {
		return this.#server.origin;
	}

	// Serves the files under the directory at paths starting with the prefix.
	mount(prefix: string, directory: string): void {
		this.#server.mount(prefix, directory);
	}

	// Takes the fixture through a round trip with the capture options and returns what differs.
	// With keepPages, the pages of a round trip that differs are written to disk and named in the
	// result; a caller that only counts differences, such as blame or a shrinker, leaves them out.
	async roundTrip(fixture: Fixture, options: Record<string, unknown> = DEFAULT_OPTIONS, { keepPages = false } = {}): Promise<RoundTripResult> {
		const pair = await this.#acquire();
		const page = this.#nextPage++;
		const served = [];
		try {
			let url = fixture.url;
			if (fixture.html !== undefined) {
				const prefix = "/pages/" + page + "/";
				Object.entries(fixture.files || {}).forEach(([name, body]) => served.push(this.#server.put(prefix + name, body, contentTypeOf(name))));
				url = this.#server.put(prefix + "index.html", fixture.html);
				served.push(url);
			}
			if (!url) {
				throw new Error(fixture.name + ": a fixture has html or a url");
			}
			await pair.capturer.navigate(url);
			if (fixture.settle) {
				await pair.capturer.evaluate(fixture.settle);
			}
			const before: Entry[] = await pair.capturer.evaluate("__cascade.snapshot(true)");
			const savedPage: string = await pair.capturer.evaluate(
				"singlefile.getPageData(Object.assign(" + JSON.stringify(options) + ", { url: location.href })).then(data => data.content)");
			// a page whose scripts went on changing it during the capture was saved in a state that
			// neither measurement saw, so the two cannot be compared
			const during: Entry[] = await pair.capturer.evaluate("__cascade.snapshot(false)");
			if (JSON.stringify(during) !== JSON.stringify(before)) {
				return { differences: [], unstable: true };
			}
			// the page's own files stop being served before the saved page loads, so that a resource
			// the capture failed to embed is missing there, as it would be for a reader
			served.forEach(servedURL => this.#server.remove(new URL(servedURL).pathname));
			const savedURL = this.#server.put("/saved/" + page + ".html", savedPage);
			served.push(savedURL);
			await pair.viewer.navigate(savedURL);
			const after: Entry[] = await pair.viewer.evaluate("__cascade.snapshot(false)");
			const differences = await compare(before, after, pair, options.removeUnusedStyles && !options.keepUnusedCustomProperties);
			const result: RoundTripResult = { differences };
			if (differences.length && keepPages) {
				result.artifacts = await writeArtifacts(fixture, savedPage, pair.capturer);
			}
			return result;
		} finally {
			served.forEach(servedURL => this.#server.remove(new URL(servedURL).pathname));
			this.#release(pair);
		}
	}

	// Names the passes that, switched off one at a time, make a failing round trip clean, which says
	// where to look: the unused-styles pass, the HTML minifier, the hidden-element removal...
	async blame(fixture: Fixture, options: Record<string, unknown> = DEFAULT_OPTIONS): Promise<string[]> {
		const blamed = [];
		for (const pass of BLAMABLE_PASSES) {
			if (options[pass]) {
				const result = await this.roundTrip(fixture, { ...options, [pass]: false });
				if (!result.differences.length && !result.unstable) {
					blamed.push(pass);
				}
			}
		}
		return blamed;
	}

	async close(): Promise<void> {
		await this.#browser.close();
		await this.#server.close();
	}

	#acquire(): Promise<TabPair> {
		const pair = this.#freePairs.pop();
		return pair ? Promise.resolve(pair) : new Promise(resolve => this.#waiters.push(resolve));
	}

	#release(pair: TabPair): void {
		const waiter = this.#waiters.shift();
		if (waiter) {
			waiter(pair);
		} else {
			this.#freePairs.push(pair);
		}
	}
}

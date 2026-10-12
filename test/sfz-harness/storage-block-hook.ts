// Model-output: Claude Opus 5.5
import { stripTypes } from "../../strip-types.js";

// With loadDeferredContentBlockStorage, the page-world hook makes localStorage and indexedDB throw
// while deferred content loads, so that what the page reads from them cannot change what it shows,
// and gives them back when the loading ends. The indexedDB branch of the end handler tested whether
// the saved copy was missing rather than present, so indexedDB stayed blocked once a capture was
// over, and a page that was never blocked lost it to undefined. In a browser, both are accessors
// of the window itself, which is how the stubs below define them.

const BLOCK_STORAGE_START_EVENT = "single-file-block-storage-start";
const BLOCK_STORAGE_END_EVENT = "single-file-block-storage-end";
const HOOK_PATH = new URL("../../processors/hooks/content/content-hooks-frames-web.ts", import.meta.url);
const STORAGE_NAMES = ["localStorage", "indexedDB"];

let failed = false;

const storages = installStubs();
new Function(stripTypes(await Deno.readTextFile(HOOK_PATH)))();

for (const capture of ["first", "second"]) {
	dispatch(BLOCK_STORAGE_START_EVENT);
	STORAGE_NAMES.forEach(name => check(`${name} throws while the ${capture} capture loads deferred content`, read(name), "blocked"));
	dispatch(BLOCK_STORAGE_END_EVENT);
	STORAGE_NAMES.forEach(name => {
		check(`${name} is given back when the ${capture} capture is done`, read(name), storages[name]);
		check(`the saved ${name} is gone from the window after the ${capture} capture`, `_singleFile_${name}` in globalThis, false);
	});
}

{
	dispatch(BLOCK_STORAGE_END_EVENT);
	STORAGE_NAMES.forEach(name => check(`an end without a start leaves ${name} as it was`, read(name), storages[name]));
}

console.log(failed ? "\nsome checks FAILED" : "\nall checks passed");
Deno.exit(failed ? 1 : 0);

/**
 * @param name the name of a storage on the window
 * @returns what the page gets when it reads the storage, or "blocked" when that throws
 */
function read(name: string): any {
	try {
		return globalThis[name];
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return "blocked";
	}
}

function dispatch(type: string): void {
	globalThis.document.dispatchEvent(new globalThis.CustomEvent(type));
}

function check(label: string, actual: any, expected: any): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

/**
 * Installs what the hook touches while it installs itself, and the two storages.
 *
 * @returns the object each storage name gives the page when nothing blocks it
 */
function installStubs(): Record<string, object> {
	globalThis.document = new globalThis.EventTarget() as any;
	globalThis.CSSStyleSheet = class CSSStyleSheet { } as any;
	globalThis.Element = class Element { } as any;
	const storages = {};
	STORAGE_NAMES.forEach(name => {
		const storage = { toString: () => "the " + name + " of the page" };
		storages[name] = storage;
		Object.defineProperty(globalThis, name, { get: () => storage, configurable: true, enumerable: true });
	});
	return storages;
}

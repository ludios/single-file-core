// Model-output: Claude Opus 5.5
// Without browser.runtime (single-file-cli, or the extension once sendMessage throws), the lazy
// loader keeps its timers itself. Setting a timer of a type replaces the previous one, which is how
// the wait is pushed back while images keep loading, but the loader stored the callback instead of
// the id setTimeout returns, so clearTimeout cancelled nothing. Every image left a timer behind: the
// wait ended one idle period after the first image rather than the last, and loadDeferredContentEnd
// was dispatched again for each image, possibly after the capture had started.
//
// The stubs are what process() touches: a page taller than the window, and a MutationObserver the
// suite calls itself, with the mutation an image whose src changes produces. setTimeout is wrapped
// to see which of the loader's timers are still pending once the wait is over.

// the loader reaches core/helper.ts, which pulls in the frame hooks, and those install themselves
// against window and document as they are evaluated: the stubs go in before the import
globalThis.window = globalThis as any;
globalThis.document = Object.assign(new globalThis.EventTarget(), {
	documentElement: { scrollHeight: 10000, scrollWidth: 500 },
	body: { scrollHeight: 10000, scrollWidth: 500 }
}) as any;
globalThis.Document = class Document { } as any;
Object.assign(globalThis, { innerHeight: 500, innerWidth: 500, scrollX: 0, scrollY: 0 });
let observerCallback: (mutations: any[]) => Promise<void>;
globalThis.MutationObserver = class MutationObserver {
	constructor(callback: (mutations: any[]) => Promise<void>) {
		observerCallback = callback;
	}
	observe() { }
	disconnect() { }
} as any;
const { process } = await import("../../processors/lazy/content/content-lazy-loader.ts");

const LOAD_DEFERRED_CONTENT_END_EVENT = "single-file-load-deferred-content-end";
// the idle time is long enough for the gaps between images to stay under it on a loaded machine
const IDLE_TIME = 100;
const IMAGE_COUNT = 5;

const nativeSetTimeout = globalThis.setTimeout, nativeClearTimeout = globalThis.clearTimeout;
const pendingTimers = new Set();
globalThis.setTimeout = ((callback: () => void, delay: number) => {
	const timerId = nativeSetTimeout(() => {
		pendingTimers.delete(timerId);
		callback();
	}, delay);
	pendingTimers.add(timerId);
	return timerId;
}) as any;
globalThis.clearTimeout = ((timerId: any) => {
	pendingTimers.delete(timerId);
	nativeClearTimeout(timerId);
}) as any;

let failed = false;

{
	const endTimes = [];
	globalThis.document.addEventListener(LOAD_DEFERRED_CONTENT_END_EVENT, () => endTimes.push(performance.now()));
	const loading = process({ loadDeferredContentMaxIdleTime: IDLE_TIME });
	let lastImageTime;
	for (let imageIndex = 0; imageIndex < IMAGE_COUNT; imageIndex++) {
		await new Promise(resolve => nativeSetTimeout(resolve, IDLE_TIME * 0.4));
		await observerCallback([srcMutation()]);
		lastImageTime = performance.now();
	}
	await loading;
	check("the wait ends one idle period after the last image", endTimes[0] - lastImageTime >= IDLE_TIME * 0.9, true);
	check("loadDeferredContentEnd is dispatched once", endTimes.length, 1);
	check("no timer of the loader outlives the wait", pendingTimers.size, 0);
}

console.log(failed ? "\nsome checks FAILED" : "\nall checks passed");
Deno.exit(failed ? 1 : 0);

/**
 * @returns the record of an attribute mutation, as the observer is called when the src of an
 *   image changes, which is what a lazy loader does when the image comes into view
 */
function srcMutation(): any {
	const image = {
		tagName: "IMG",
		src: "https://example.com/image.png",
		classList: { contains: () => false },
		setAttribute() { },
		addEventListener() { }
	};
	return { type: "attributes", attributeName: "src", target: image };
}

function check(label: string, actual: any, expected: any): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}

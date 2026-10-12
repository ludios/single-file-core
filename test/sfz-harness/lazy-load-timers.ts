// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// Without browser.runtime (single-file-cli), or in the extension once sendMessage throws, the lazy
// loader keeps its timers itself. Setting a timer of a type replaces the previous one, which is how
// the wait is pushed back while images keep loading, but the loader stored the callback instead of
// the id setTimeout returns, so clearTimeout cancelled nothing. When sendMessage threw, the id was
// lost anyway, because the timers of the background shared the map. Every image left a timer
// behind: the wait ended one idle period after the first image rather than the last, and
// loadDeferredContentEnd was dispatched again for each image, possibly after the capture had
// started. An image that finished loading between the end of the wait and its last half period
// also set a timer the end did not clear, which ended the wait a second time.
//
// Once the timers were cancelled, every image pushed back the timer that forces the end, so a page
// that kept changing an image was waited on until it stopped. The wait now ends at a deadline,
// MAX_WAIT_IDLE_TIMES idle times after it started.
//
// The stubs are what process() touches: a page taller than the window, and a MutationObserver the
// suite calls itself, with the mutation an image whose src changes produces. setTimeout is wrapped
// to see which of the loader's timers are still pending once the wait is over.

// the loader reaches core/helper.ts, which pulls in the frame hooks, and those install themselves
// against window and document as they are evaluated: the stubs go in before the import
let observerCallback: (mutations: MutationRecord[]) => Promise<void>;
// the loader reads browser.runtime.sendMessage on each call, so each case sets it
const runtime: { sendMessage?: () => Promise<unknown> } = {};
Object.assign(globalThis, {
	window: globalThis,
	document: Object.assign(new globalThis.EventTarget(), {
		documentElement: { scrollHeight: 10000, scrollWidth: 500 },
		body: { scrollHeight: 10000, scrollWidth: 500 }
	}),
	Document: class Document { },
	innerHeight: 500, innerWidth: 500, scrollX: 0, scrollY: 0,
	MutationObserver: class MutationObserver {
		constructor(callback: (mutations: MutationRecord[]) => Promise<void>) {
			observerCallback = callback;
		}
		observe(): void { }
		disconnect(): void { }
	},
	browser: { runtime }
});
const { process } = await import("../../processors/lazy/content/content-lazy-loader.ts");

const LOAD_DEFERRED_CONTENT_END_EVENT = "single-file-load-deferred-content-end";
const IMAGE_LOADED_EVENT = "single-file-image-loaded";
// the idle time leaves a margin of 120 ms over the gaps between images for a loaded machine
const IDLE_TIME = 200;
const IMAGE_COUNT = 5;
// as in the loader, and a shorter idle time for the case that waits for the deadline
const MAX_WAIT_IDLE_TIMES = 40;
const DEADLINE_IDLE_TIME = 50;

type TimerId = ReturnType<typeof setTimeout>;
const nativeSetTimeout = globalThis.setTimeout, nativeClearTimeout = globalThis.clearTimeout;
const pendingTimers = new Set<TimerId>();
Object.assign(globalThis, {
	setTimeout(callback: () => void, delay: number): TimerId {
		const timerId = nativeSetTimeout(() => {
			pendingTimers.delete(timerId);
			callback();
		}, delay);
		pendingTimers.add(timerId);
		return timerId;
	},
	clearTimeout(timerId: TimerId): void {
		pendingTimers.delete(timerId);
		nativeClearTimeout(timerId);
	}
});

const CASES = [
	{ name: "without browser.runtime", sendMessage: undefined },
	{ name: "when sendMessage throws", sendMessage: () => Promise.reject(new Error("the background cannot be reached")) }
];

let failed = false;

for (const { name, sendMessage } of CASES) {
	runtime.sendMessage = sendMessage;
	const endTimes = [];
	const onEnd = () => {
		endTimes.push(performance.now());
		// an image the page created finishes loading just after the end
		nativeSetTimeout(() => globalThis.document.dispatchEvent(new globalThis.CustomEvent(IMAGE_LOADED_EVENT, { detail: "https://example.com/late.png" })), IDLE_TIME * 0.1);
	};
	globalThis.document.addEventListener(LOAD_DEFERRED_CONTENT_END_EVENT, onEnd);
	const loading = process({ loadDeferredContentMaxIdleTime: IDLE_TIME });
	let lastImageTime;
	for (let imageIndex = 0; imageIndex < IMAGE_COUNT; imageIndex++) {
		await sleep(IDLE_TIME * 0.4);
		await observerCallback([srcMutation()]);
		lastImageTime = performance.now();
	}
	await loading;
	check(`${name}, the wait ends one idle period after the last image`, endTimes[0] - lastImageTime >= IDLE_TIME * 0.9, true);
	check(`${name}, no timer of the loader outlives the wait`, pendingTimers.size, 0);
	await sleep(IDLE_TIME * 1.5);
	check(`${name}, loadDeferredContentEnd is dispatched once`, endTimes.length, 1);
	globalThis.document.removeEventListener(LOAD_DEFERRED_CONTENT_END_EVENT, onEnd);
}

{
	runtime.sendMessage = undefined;
	const deadline = DEADLINE_IDLE_TIME * MAX_WAIT_IDLE_TIMES;
	const endTimes = [];
	const onEnd = () => endTimes.push(performance.now());
	globalThis.document.addEventListener(LOAD_DEFERRED_CONTENT_END_EVENT, onEnd);
	const startTime = performance.now();
	const loading = process({ loadDeferredContentMaxIdleTime: DEADLINE_IDLE_TIME });
	// the page changes an image until the wait ends, or for three deadlines when it does not
	while (!endTimes.length && performance.now() - startTime < deadline * 3) {
		await sleep(DEADLINE_IDLE_TIME * 0.4);
		await observerCallback([srcMutation()]);
	}
	check("on a page that never stops changing an image, the wait ends by its deadline", endTimes[0] - startTime <= deadline * 1.25, true);
	await loading;
	check("and no timer of the loader outlives it", pendingTimers.size, 0);
	globalThis.document.removeEventListener(LOAD_DEFERRED_CONTENT_END_EVENT, onEnd);
}

console.log(failed ? "\nsome checks FAILED" : "\nall checks passed");
Deno.exit(failed ? 1 : 0);

/**
 * @returns the record of an attribute mutation, as the observer is called when the src of an
 *   image changes, which is what a lazy loader does when the image comes into view
 */
function srcMutation(): MutationRecord {
	const image = {
		tagName: "IMG",
		src: "https://example.com/image.png",
		classList: { contains: () => false },
		setAttribute() { },
		addEventListener() { }
	};
	return { type: "attributes", attributeName: "src", target: image } as unknown as MutationRecord;
}

function sleep(delay: number): Promise<void> {
	return new Promise(resolve => nativeSetTimeout(resolve, delay));
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

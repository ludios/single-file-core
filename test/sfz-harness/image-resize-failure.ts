// Model-output: Claude Opus 5.5
// resizeImage() falls back to a <canvas> and toBlob when OffscreenCanvas is missing or throws. When
// the encoder fails, toBlob calls back with null, and the callback threw an Error. That throw runs in
// the callback, which the browser calls later, not in the Promise executor, so it never rejected the
// promise: the await never returned, the surrounding try/catch never saw it, and the capture waited
// forever on that image instead of keeping the original data URI.
//
// The stub calls back asynchronously, as browsers do. A synchronous call would run inside the
// executor, where the throw rejects the promise, and the bug would not show.
globalThis.window = globalThis as any;
globalThis.document = {} as any;
globalThis.Document = class Document { } as any;
globalThis.MutationObserver = class MutationObserver { observe() { } } as any;

globalThis.Image = class Image {
	declare naturalWidth: number;
	declare naturalHeight: number;
	declare onload: () => void;
	set src(value: string) {
		this.naturalWidth = 400;
		this.naturalHeight = 600;
		void Promise.resolve().then(() => this.onload());
	}
} as any;

globalThis.OffscreenCanvas = class OffscreenCanvas {
	constructor() {
		throw new Error("OffscreenCanvas is not available");
	}
} as any;

let encoderFails;

const doc: any = {
	createElement() {
		return {
			getContext() {
				return { drawImage() { } };
			},
			toBlob(callback: BlobCallback, type: string): void {
				setTimeout(() => callback(encoderFails ? null : new Blob(["resized"], { type })), 0);
			}
		};
	}
};

const { resizeImage } = await import("../../core/lib/processor-helper-common.ts");

const WEBP_DATA_URI = "data:image/webp;base64,UklGRgAAAABXRUJQVlA4IA==";
const TIMEOUT = "timed out";

let failed = false;

async function resize(): Promise<string> {
	let timeoutId;
	const timeout = new Promise<string>(resolve => timeoutId = setTimeout(() => resolve(TIMEOUT), 2000));
	const result = await Promise.race([resizeImage(doc, WEBP_DATA_URI, { imageReductionFactor: 2 }), timeout]);
	globalThis.clearTimeout(timeoutId);
	return result;
}

// the control: the same stub, with an encoder that works, does replace the image
encoderFails = false;
{
	const result = await resize();
	check("a working encoder replaces the image", result != TIMEOUT && result != WEBP_DATA_URI && result.startsWith("data:image/webp;base64,"), true);
}

encoderFails = true;
{
	const result = await resize();
	check("a failing encoder does not hang", result != TIMEOUT, true);
	check("a failing encoder keeps the original image", result, WEBP_DATA_URI);
}

if (failed) {
	console.log("\nchecks failed");
	Deno.exit(1);
} else {
	console.log("\nall checks passed");
}

function check(label: string, actual: any, expected: any): void {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

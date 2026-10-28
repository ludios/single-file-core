// Model-output: Claude Opus 5.5
// With addProof, the page data carries the SHA-256 of the saved page, which the extension registers
// as the proof of its existence. A compressed page's hash was that of its HTML before the archive was
// built, so it matched no file the user had; it is now the hash of the archive's bytes. The control
// is an uncompressed page, whose hash is that of its HTML.
import { capturePageData, html } from "./common.ts";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html("<p>proof</p>");

let failed = false;

{
	const pageData = await capturePageData({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, compressContent: true, addProof: true });
	const bytes = new Uint8Array(pageData.content as number[]);
	check("a compressed page is hashed as the archive's bytes", pageData.hash, await sha256(bytes));
}

{
	const pageData = await capturePageData({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, addProof: true });
	check("control: an uncompressed page is hashed as its HTML", pageData.hash, await sha256(new TextEncoder().encode(pageData.content as string)));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
	return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

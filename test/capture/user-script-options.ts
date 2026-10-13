// Model-output: Claude Opus 5.5
// A user script is asked, before the capture, with an event any script of the page can listen to,
// and may answer with options of its own, which the capture takes. The options it was sent held the
// credentials of the extension's destinations, and an answer could set any option, so a page could
// read the tokens or send the saved page to a destination of its choosing. The credentials and the
// destination settings are now kept from the request and from the answer alike; the other options
// still go both ways.
import "./dom.ts";
import type { CaptureOptions } from "../../core/types.ts";

const { WAIT_FOR_USERSCRIPT_PROPERTY_NAME, initUserScriptHandler } = await import("../../core/helper.ts");

const EVENT_PREFIX = "single-file-test";
let failed = false;

initUserScriptHandler();
globalThis.dispatchEvent(new globalThis.CustomEvent("single-file-user-script-init"));

const options: CaptureOptions & Record<string, unknown> = { removeHiddenElements: false, password: "secret", githubToken: "token", S3SecretKey: "key" };
let requestOptions;
globalThis.addEventListener(EVENT_PREFIX + "-request", (event: CustomEvent) => {
	event.preventDefault();
	requestOptions = event.detail.options;
	const answer = { options: { removeHiddenElements: true, password: "page", saveToGitHub: true, githubRepository: "page/repository" } };
	globalThis.dispatchEvent(new globalThis.CustomEvent(EVENT_PREFIX + "-response", { detail: answer }));
});
await globalThis[WAIT_FOR_USERSCRIPT_PROPERTY_NAME](EVENT_PREFIX, options);

check("a user script is sent the settings", requestOptions.removeHiddenElements, false);
check("but not the credentials", ["password", "githubToken", "S3SecretKey"].filter(name => name in requestOptions).join(), "");
check("its answer sets the settings", options.removeHiddenElements, true);
check("but not the credentials", options.password, "secret");
check("nor the destination", ["saveToGitHub", "githubRepository"].filter(name => name in options).join(), "");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

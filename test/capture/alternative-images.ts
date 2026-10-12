// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
import { capture, helper, html } from "./common.ts";
import { Window } from "npm:happy-dom@20.14.5";

const PAGE_URL = "https://example.com/page.html";
const IMAGE_ATTRIBUTE_NAME = helper.IMAGE_ATTRIBUTE_NAME;
const PAGE = html("<picture><source srcset=\"large.png 2x\" media=\"(min-width: 800px)\" width=\"200\" height=\"100\"><img src=\"small.png\" srcset=\"medium.png 1.5x\" width=\"100\" height=\"50\"></picture>");

let failed = false;

// `removeAlternativeImages` deletes the <source> elements and the srcset of every image once the
// resources are in, so with it on the alternative variants were downloaded and then thrown away.
// Skipping the download needed a second, hidden option, `blockAlternativeImages`, which shipped on by
// default in May 2024: since then every save carried the variants only when BOTH were off, and the
// checkbox that promises to keep them did nothing when unchecked, since the hidden one still emptied
// every srcset. One option now does both: on, one image per img is requested; off, the variants are
// downloaded and kept, with their media queries and sizes, so the saved page stays responsive. The
// hidden name stays accepted as an alias, for the CLI flag and a stored profile.
{
	const requested = [];
	const resources = pageResources(requested);
	const page = await capture(resources, { url: PAGE_URL, content: PAGE, removeAlternativeImages: true });
	check("without the data of the live page, the src is requested", requested.includes("small.png"), true);
	check("the srcset of the image is not requested", requested.includes("medium.png"), false);
	check("the srcset of a source is not requested", requested.includes("large.png"), false);
	check("the sources are removed", page.includes("<source"), false);
	check("the image keeps its src", /<img[^>]*\ssrc="data:image\/png;base64,/.test(page), true);
	check("the image loses its srcset", /<img[^>]*srcset=/.test(page), false);
}

{
	const requested = [];
	const resources = pageResources(requested);
	const page = await capture(resources, { url: PAGE_URL, content: PAGE, removeAlternativeImages: false });
	check("the srcset of the image is requested", requested.includes("medium.png"), true);
	check("the srcset of a source is requested", requested.includes("large.png"), true);
	check("the source is kept with its variant", /<source[^>]*srcset="data:image\/png;base64,[^"]+ 2x"/.test(page), true);
	check("the source keeps its media query", /<source[^>]*media="\(min-width: 800px\)"/.test(page), true);
	check("the source keeps its size", /<source[^>]*width="200"/.test(page), true);
	check("the image keeps its srcset", /<img[^>]*srcset="data:image\/png;base64,[^"]+ 1\.5x"/.test(page), true);
}

{
	check("blockAlternativeImages fills removeAlternativeImages", helper.normalizeOptions({ blockAlternativeImages: false }).removeAlternativeImages, false);
	check("removeAlternativeImages wins when both are set", helper.normalizeOptions({ blockAlternativeImages: true, removeAlternativeImages: false }).removeAlternativeImages, false);
}

// Which image is kept. The one the browser displayed depends on the screen the page was saved on:
// a 1x screen takes the 1x candidate, and the saved page is blurry on every sharper screen since
// the other resolutions are gone. preProcessDoc finds the source set the browser chose from (the
// browser exposes no API for it): the first <source> whose media matches and whose srcset holds
// currentSrc, else the img's own srcset, with its src as a 1x candidate when the browser counts it
// as one (no 1x candidate and no width descriptor), and records the candidate with the largest
// descriptor, the sizes a width descriptor is read against, and the width and height of the
// <source>. Candidates the browser drops for a bad descriptor are left out. Sources with other
// media queries are other crops, so they are not compared. The width and height are needed because
// a browser sizes the image of a <picture> from the <source> it picked when that source has either,
// not from the img, which only describes the fallback: measured on broadinstitute.org, 559x393 live
// against 499x351 saved, the same JPEG in both.
{
	const window = new Window({ url: PAGE_URL });
	const document = window.document;
	globalThis.HTMLElement = window.HTMLElement as any;
	globalThis.SVGElement = window.SVGElement as any;
	document.body.innerHTML = `
		<picture id="matched"><source srcset="phone.png 1x, phone@2x.png 2x" media="(max-width: 600px)" width="300" height="150"><source srcset="large.png 1x, large@2x.png 2x" media="(min-width: 800px)" width="200" height="100"><img src="small.png" width="100" height="50"></picture>
		<picture id="unsized"><source srcset="large.png" media="(min-width: 800px)"><img src="small.png" width="100" height="50"></picture>
		<picture id="fallback"><source srcset="large.png" media="(min-width: 800px)" width="200" height="100"><img src="small.png" width="100" height="50"></picture>
		<picture id="relative"><source srcset="../images/large.png 2x" width="200" height="100"><img src="small.png"></picture>
		<picture id="half"><source srcset="large.png 2x" width="200"><img src="small.png" width="100" height="50"></picture>
		<img id="density" src="a.png" srcset="b.png 2x, c.png 3x">
		<img id="width" src="a.png" srcset="b.png 400w, c.png 800w" sizes="(max-width: 600px) 100vw, 600px">
		<img id="tie" src="a.png" srcset="b.png, c.png 1x">
		<img id="small" src="a.png" srcset="b.png 0.5x">
		<img id="invalid" src="a.png" srcset="b.png 600h, c.png 1x">
		<img id="plain" src="a.png">
		<img id="script" src="a.png" srcset="b.png 2x">
	`;
	// happy-dom mirrors src into currentSrc and never selects a source, so the browser's choice is set here
	setCurrentSrc("matched", "https://example.com/large.png");
	setCurrentSrc("unsized", "https://example.com/large.png");
	setCurrentSrc("fallback", "https://example.com/small.png");
	setCurrentSrc("relative", "https://example.com/images/large.png");
	setCurrentSrc("half", "https://example.com/large.png");
	setCurrentSrc("density", "https://example.com/a.png");
	setCurrentSrc("width", "https://example.com/b.png");
	setCurrentSrc("tie", "https://example.com/b.png");
	setCurrentSrc("small", "https://example.com/a.png");
	setCurrentSrc("invalid", "https://example.com/c.png");
	setCurrentSrc("plain", "https://example.com/a.png");
	setCurrentSrc("script", "blob:https://example.com/1234");
	const data = helper.preProcessDoc(document as any, window as any, { removeAlternativeImages: true });
	check("the matched source is found from currentSrc, skipping the one whose media does not match; its largest candidate is kept with its size", json(kept(data, "matched")), json({ url: "https://example.com/large@2x.png", d: 2, source: { width: "200", height: "100" } }));
	check("a matched source without width or height gives none", json(kept(data, "unsized")), json({ url: "https://example.com/large.png" }));
	check("the fallback src of the img matches no source, and the img has no srcset", kept(data, "fallback"), undefined);
	check("a relative srcset URL is resolved against the document before matching", json(kept(data, "relative")), json({ url: "https://example.com/images/large.png", d: 2, source: { width: "200", height: "100" } }));
	check("a source with one dimension gives both, the missing one as null", json(kept(data, "half")), json({ url: "https://example.com/large.png", d: 2, source: { width: "200", height: null } }));
	check("the displayed src is the 1x of the img's own set, whose largest density wins", json(kept(data, "density")), json({ url: "https://example.com/c.png", d: 3 }));
	check("the largest width descriptor wins and carries the sizes", json(kept(data, "width")), json({ url: "https://example.com/c.png", w: 800, sizes: "(max-width: 600px) 100vw, 600px" }));
	check("of equal candidates the first stays, a candidate without descriptor being 1x, and the src stays out of a set with a 1x candidate", json(kept(data, "tie")), json({ url: "https://example.com/b.png" }));
	check("the src joins a set without a 1x candidate and wins over a smaller density", json(kept(data, "small")), json({ url: "https://example.com/a.png", d: 1 }));
	check("a candidate with a descriptor the browser rejects is left out", json(kept(data, "invalid")), json({ url: "https://example.com/c.png", d: 1 }));
	check("an img without srcset has nothing to choose from", kept(data, "plain"), undefined);
	check("an img displayed from outside its set has nothing to choose from", kept(data, "script"), undefined);
	check("nothing is chosen when the option is off", helper.preProcessDoc(document as any, window as any, {}).images.every(imageData => !imageData.kept), true);

	function setCurrentSrc(id: string, currentSrc: string): void {
		Object.defineProperty(document.getElementById(id).querySelector("img") || document.getElementById(id), "currentSrc", { value: currentSrc });
	}

	function kept(docData: any, id: string): any {
		const imgElement = document.getElementById(id).querySelector("img") || document.getElementById(id);
		return docData.images[Number(imgElement.getAttribute(IMAGE_ATTRIBUTE_NAME))].kept;
	}
}

// How the kept image is written. The saved page holds one candidate, so the browser sizes it from
// its own pixels unless told its density: measured in Chrome, `src="x.png" srcset="x.png 2x"` shows
// a 400px image 400px wide on a 1x screen and 200px wide on a 2x one, since the src joins the set
// as a 1x candidate, while `srcset="x.png 2x"` alone shows it 200px wide on both, as does `src=""`
// next to it, and `srcset="x.png 400w" sizes="100px"` 100px wide on both. So a candidate with a
// descriptor becomes the only entry of the srcset next to an empty src, which keeps [src] selectors
// matching, and a 1x candidate the src; either is requested instead of the displayed image. When
// the candidate does not come back, such as a 404 or a file over the size cap, the displayed image
// is the src again, as it would have been before. A chosen source with a width or a height is what
// the browser sizes the img by, so its values replace both of the img's own. An img the browser
// displayed from outside its set keeps the displayed image, and one blanked for being hidden stays
// blank.
{
	const images = [
		{ currentSrc: "https://example.com/small.png", kept: { url: "https://example.com/large.png", d: 2, source: { width: "200", height: "100" } } },
		{ currentSrc: "https://example.com/small.png", kept: { url: "https://example.com/large.png", w: 800, sizes: "50vw" } },
		{ currentSrc: "https://example.com/small.png", kept: { url: "https://example.com/medium.png" } },
		{ currentSrc: "https://example.com/other.png" },
		{ currentSrc: "https://example.com/small.png", kept: { url: "https://example.com/large.png", d: 2 }, size: { pxWidth: 0, pxHeight: 0 } },
		{ currentSrc: "https://example.com/small.png", kept: { url: "https://example.com/large.png", d: 2, source: { width: "200", height: null } } }
	];
	const content = html(
		"<picture><source srcset=\"large.png 2x\" media=\"(min-width: 800px)\" width=\"200\" height=\"100\"><img id=\"density\" src=\"small.png\" width=\"100\" height=\"50\" " + IMAGE_ATTRIBUTE_NAME + "=\"0\"></picture>" +
		"<img id=\"width\" src=\"small.png\" srcset=\"large.png 800w\" sizes=\"100vw\" " + IMAGE_ATTRIBUTE_NAME + "=\"1\">" +
		"<img id=\"plain\" src=\"small.png\" srcset=\"medium.png\" " + IMAGE_ATTRIBUTE_NAME + "=\"2\">" +
		"<img id=\"script\" src=\"small.png\" srcset=\"medium.png 2x\" " + IMAGE_ATTRIBUTE_NAME + "=\"3\">" +
		"<img id=\"blank\" src=\"small.png\" srcset=\"large.png 2x\" " + IMAGE_ATTRIBUTE_NAME + "=\"4\">" +
		"<picture><noscript><source srcset=\"large.png 2x\"></noscript><source srcset=\"large.png 2x\" width=\"200\"><img id=\"half\" src=\"small.png\" width=\"100\" height=\"50\" " + IMAGE_ATTRIBUTE_NAME + "=\"5\"></picture>");
	const requested = [];
	let page = await capture(pageResources(requested), { url: PAGE_URL, content, images, removeAlternativeImages: true, removeHiddenElements: true });
	check("the displayed image is not requested when another is kept", requested.includes("small.png"), false);
	check("the sources are removed, a nested one too", page.includes("<source"), false);
	check("a density candidate is the lone srcset entry with its descriptor", attribute("density", "srcset"), dataURI("large.png") + " 2x");
	check("next to an empty src", attribute("density", "src"), "");
	check("the img takes the size of the source removed with it", attribute("density", "width") + "x" + attribute("density", "height"), "200x100");
	check("a source with a width alone takes the img's height away", attribute("half", "width") + "x" + attribute("half", "height"), "200xundefined");
	check("a width candidate is the lone srcset entry with its descriptor", attribute("width", "srcset"), dataURI("large.png") + " 800w");
	check("and keeps the sizes of its set", attribute("width", "sizes"), "50vw");
	check("a candidate without descriptor is the src", attribute("plain", "src"), dataURI("medium.png"));
	check("and leaves no srcset", attribute("plain", "srcset"), undefined);
	check("an img displayed from outside its set keeps the displayed image", attribute("script", "src"), dataURI("other.png"));
	check("and loses its srcset", attribute("script", "srcset"), undefined);
	check("a blanked img stays blank", attribute("blank", "src"), helper.EMPTY_RESOURCE);
	check("and gets no srcset", attribute("blank", "srcset"), undefined);
	check("the stashed origin URL of a replaced src does not leak", /data-single-file-origin/.test(page), false);
	const kept = await capture(pageResources([]), { url: PAGE_URL, content, images, removeAlternativeImages: false });
	check("the img keeps its own size when the sources are kept", /<img id="density"[^>]*width="100" height="50"/.test(kept), true);
	const missing = [{ currentSrc: "https://example.com/small.png", kept: { url: "https://example.com/missing.png", d: 2, source: { width: "200", height: "100" } } }];
	page = await capture(pageResources(requested), { url: PAGE_URL, content, images: missing, removeAlternativeImages: true });
	check("a kept candidate that does not come back gives the displayed image back as the src", attribute("density", "src"), dataURI("small.png"));
	check("with no srcset left", attribute("density", "srcset"), undefined);
	check("the stashed displayed image does not leak either", /data-single-file-origin/.test(page), false);

	// the value of an attribute of the img, "" for one written bare, as the serializer writes an empty value
	function attribute(id: string, name: string): string {
		const match = page.match(new RegExp("<img id=\"" + id + "\"[^>]*>"))[0].match(new RegExp("\\s" + name + "(?:=\"([^\"]*)\")?(?=[\\s>])"));
		return match ? match[1] || "" : undefined;
	}
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function pageResources(requested: string[]): Record<string, any> {
	const image = name => ({ body: "PNG " + name, contentType: "image/png", onRequest: () => requested.push(name) });
	return {
		[PAGE_URL]: { body: PAGE },
		"https://example.com/small.png": image("small.png"),
		"https://example.com/medium.png": image("medium.png"),
		"https://example.com/large.png": image("large.png"),
		"https://example.com/other.png": image("other.png")
	};
}

// the data URI an image of pageResources is embedded as
function dataURI(name: string): string {
	return "data:image/png;base64," + btoa("PNG " + name);
}

function json(value: any): string {
	return JSON.stringify(value);
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

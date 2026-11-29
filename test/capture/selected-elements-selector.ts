import "./dom.ts";

// selectedElementsSelector is "save selection" for a caller with no user: the elements matching
// the selector are marked the way the content script marks a selection, with their descendants and
// their ancestors, and removeUnselectedElements then keeps them, hides what comes before and removes
// what comes after. removedElementsSelector has already run, in preProcessPage, so what it removes is
// gone from what is kept as well. A selector matching nothing, or one the parser rejects, saves the
// whole page.
import { capture, html, helper } from "./common.ts";

const SELECTED = helper.SELECTED_CONTENT_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";
const PAGE = html(
	"<header>top</header>" +
	"<main><nav>menu</nav><article><h1>title</h1><p class=\"ad\">advert</p><p>body text</p></article><aside>related</aside></main>" +
	"<section><article>second article</article></section>" +
	"<footer>bottom</footer>");
const RESOURCES = { [PAGE_URL]: { body: PAGE } };

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selectedElementsSelector: "main article" });
	check("the matching element is kept with its descendants", content.includes("<h1>title</h1>") && content.includes("body text"), true);
	check("its ancestors are kept", content.includes("<main") && content.includes("<article"), true);
	check("the sibling before it is hidden", /<nav[^>]*class="sf-unselected"/.test(content), true);
	check("and emptied", content.includes("menu"), false);
	check("the sibling after it is removed", content.includes("related"), false);
	check("the elements after the kept branch are removed", content.includes("second article") || content.includes("bottom"), false);
	check("the elements before the kept branch are hidden", /<header[^>]*class="sf-unselected"/.test(content), true);
	check("the marks are removed", content.includes(SELECTED), false);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selectedElementsSelector: "article" });
	check("two matches in two branches are both kept", content.includes("body text") && content.includes("second article"), true);
	check("what lies between them is removed", content.includes("related"), false);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selectedElementsSelector: "main article", removedElementsSelector: ".ad" });
	check("removedElementsSelector applies inside the kept elements", content.includes("advert"), false);
	check("and leaves the rest of them", content.includes("body text"), true);
}
{
	// a selection the user made is kept with the elements of the selector: selectElements called
	// removeUnselectedElements itself, and the task of the selected option ran it again on a page
	// whose marks the first run had removed, which hid every element of the body
	const page = html("<header>top</header><main " + SELECTED + "><p " + SELECTED + ">user selection</p><aside>related</aside></main><footer>bottom</footer>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, selected: true, selectedElementsSelector: "footer" });
	check("with selected, the user's selection is kept", content.includes("user selection"), true);
	check("and the elements of the selector", content.includes("bottom"), true);
	check("what neither selects is hidden or removed", content.includes("top") || content.includes("related"), false);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selectedElementsSelector: "video" });
	check("control: a selector matching nothing saves the whole page", content.includes("top</header>") && content.includes("related") && content.includes("bottom</footer>"), true);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selectedElementsSelector: "article[" });
	check("control: a selector the parser rejects saves the whole page", content.includes("top</header>") && content.includes("related") && content.includes("bottom</footer>"), true);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE });
	check("control: nothing changes without the option", content.includes("top</header>") && content.includes("related") && content.includes("bottom</footer>") && !content.includes("visibility") && !content.includes("sf-unselected"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

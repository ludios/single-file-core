// Model-output: Claude Fable 5.1
// The script that measures a page: run inside the browser, in the page before it is saved and in the
// saved page once reopened, and the two measurements are compared outside. It records, for every
// element that renders, a hash of its whole computed style and of the computed styles of its
// pseudo-elements, and its box, so that a declaration the capture dropped or a selector it broke
// shows up as a different hash. Elements are matched between the two pages by an attribute this
// script adds, since a saved page can lose the hidden elements and so the positions of the rest.
//
// installCascadeProbe is injected as the text of its own source, so it must name nothing outside
// itself. It installs globalThis.__cascade.

interface Entry {
	id: string;
	tag: string;
	// the capture may drop the element as hidden, so its absence from the saved page is no finding
	hidden: boolean;
	rect: number[];
	// hash of the computed style by pseudo-element, "" for the element itself
	styles: Record<string, string>;
}

type Detail = Record<string, string>;

export { installCascadeProbe };
export type { Entry, Detail };

function installCascadeProbe(): void {
	const ATTRIBUTE = "data-cascade";
	const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "TITLE", "TEMPLATE", "BASE", "HEAD", "NOSCRIPT"]);
	// pseudo-elements the browser computes styles for, each with the test that says it exists, given
	// the pseudo-element's own computed style and its element
	const PSEUDO_ELEMENTS: [string, (style: CSSStyleDeclaration, element: Element) => boolean][] = [
		["::before", style => style.content !== "none" && style.content !== "normal"],
		["::after", style => style.content !== "none" && style.content !== "normal"],
		["::marker", (_, element) => getComputedStyle(element).display.includes("list-item")],
		["::first-line", () => true],
		["::first-letter", () => true],
		["::placeholder", (_, element) => element.tagName === "INPUT" || element.tagName === "TEXTAREA"]
	];

	// cyrb53, a 53-bit string hash: the style of one element is a few thousand characters, and only
	// the comparison needs it, so the hash travels instead
	function hash(text: string): string {
		let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
		for (let index = 0; index < text.length; index++) {
			const code = text.charCodeAt(index);
			h1 = Math.imul(h1 ^ code, 2654435761);
			h2 = Math.imul(h2 ^ code, 1597334677);
		}
		h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
		h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
		return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
	}

	// A url() value changes its text on the way through a capture, from the resource's address to a
	// data: URI or to nothing, whatever the cascade did; the value is compared by its kind only.
	function normalize(value: string): string {
		return value.replace(/url\("?(data:|https?:|blob:|about:)[^")]*"?\)/g, "url(*)");
	}

	// The computed style, property by property.
	function properties(element: Element, pseudo: string | null): Detail {
		const style = getComputedStyle(element, pseudo);
		const values: Detail = {};
		for (let index = 0; index < style.length; index++) {
			const name = style[index];
			values[name] = normalize(style.getPropertyValue(name));
		}
		return values;
	}

	// sorted, because the browser lists custom properties in an order of its own that differs
	// between documents
	function styleText(element: Element, pseudo: string | null): string {
		return Object.entries(properties(element, pseudo)).toSorted(([a], [b]) => a < b ? -1 : 1).map(([name, value]) => name + ":" + value).join("\n");
	}

	// Whether nothing in the element's subtree renders: it is not displayed, or the browser does
	// not style it at all, as in a document with no browsing context.
	function isSubtreeHidden(element: Element): boolean {
		const display = getComputedStyle(element).display;
		return display === "none" || !display;
	}

	// Whether the capture may drop the element itself as hidden although its children can still
	// render: it is invisible, absolutely or fixed positioned, with no box, no anchor name and no
	// counter, or it is an invisible frame, which is the test of core/helper.ts. Such an element is
	// not expected in the saved page; its children are measured on their own, and whatever its
	// removal does to them is measured on them.
	function isRemovable(element: Element): boolean {
		const style = getComputedStyle(element);
		if (style.visibility === "hidden" && element.tagName === "IFRAME") {
			return true;
		}
		if ((style.opacity === "0" || style.visibility === "hidden") && style.display !== "contents" && (style.position === "absolute" || style.position === "fixed")) {
			const rect = element.getBoundingClientRect();
			return !rect.width && !rect.height && ["anchor-name", "counter-increment", "counter-reset", "counter-set"].every(property => ["none", ""].includes(style.getPropertyValue(property)));
		}
		return false;
	}

	// Every element in tree order, open shadow trees included, with whether it is inside a subtree
	// the browser does not display.
	function* walk(root: Document | ShadowRoot | Element, hidden: boolean): Generator<[Element, boolean]> {
		for (const element of (root as Element).children) {
			if (SKIPPED_TAGS.has(element.tagName) || element.matches("picture > source")) {
				continue;
			}
			const subtreeHidden = hidden || isSubtreeHidden(element);
			yield [element, subtreeHidden];
			if (element.shadowRoot) {
				yield* walk(element.shadowRoot, subtreeHidden);
			}
			yield* walk(element, subtreeHidden);
		}
	}

	function describe(element: Element, subtreeHidden: boolean): Entry {
		const entry: Entry = { id: element.getAttribute(ATTRIBUTE) || "", tag: element.localName, hidden: subtreeHidden || isRemovable(element), rect: [], styles: {} };
		if (subtreeHidden) {
			return entry;
		}
		const rect = element.getBoundingClientRect();
		entry.rect = [rect.x, rect.y, rect.width, rect.height].map(value => Math.round(value * 100) / 100);
		entry.styles[""] = hash(styleText(element, null));
		for (const [pseudo, exists] of PSEUDO_ELEMENTS) {
			if (exists(getComputedStyle(element, pseudo), element)) {
				entry.styles[pseudo] = hash(styleText(element, pseudo));
			}
		}
		return entry;
	}

	// Measures the page. With tag, numbers the elements first; without, reads the numbers the page
	// already carries, which is what the reopened saved page does.
	function snapshot(tag: boolean): Entry[] {
		const entries = [];
		let next = 0;
		for (const [element, subtreeHidden] of walk(document, false)) {
			if (tag) {
				element.setAttribute(ATTRIBUTE, String(next++));
			}
			entries.push(describe(element, subtreeHidden));
		}
		return entries;
	}

	// The computed style of one numbered element, or of one of its pseudo-elements, property by property.
	function detail(id: string, pseudo: string): Detail | null {
		for (const [element] of walk(document, false)) {
			if (element.getAttribute(ATTRIBUTE) === id) {
				return properties(element, pseudo || null);
			}
		}
		return null;
	}

	(globalThis as any).__cascade = { snapshot, detail };
}

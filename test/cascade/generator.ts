// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// Random pages for the round trip, built so that many rules compete on the same elements through
// everything the cascade sorts by: origin and importance, layers named and anonymous, nested and
// ordered by statement, scopes with limits and their proximity, specificity through :is/:where/
// :not/:has and nth-child, source order across sheets and imports, with conditional rules true
// and false, nested rules and trailing declarations, inline styles, shorthands next to longhands
// and logical properties, custom properties and the cascade keywords, invalid values beside valid
// ones, and the markup the saved page changes: empty attributes, hidden elements between
// siblings, whitespace-only text. A page is a model first, so that a failing one can be shrunk by
// removing its parts until nothing more can go without the failure going too.
//
// Everything is driven by one seeded generator, so a seed names a page.

interface Declaration {
	property: string;
	value: string;
	important: boolean;
}

interface Rule {
	kind: "rule";
	selectors: string[];
	declarations: Declaration[];
	nested: Statement[];
	// declarations written after the nested rules, which cascade after them
	trailing: Declaration[];
}

interface Block {
	kind: "block";
	prelude: string;
	statements: Statement[];
}

// a statement without a block: a layer order, an import
interface Line {
	kind: "line";
	text: string;
}

type Statement = Rule | Block | Line;

interface Element {
	tag: string;
	attributes: Record<string, string>;
	style: Declaration[];
	text: string;
	children: Element[];
}

interface Sheet {
	statements: Statement[];
	// the media attribute of the style element
	media?: string;
	// in the body rather than the head, where a @scope without a prelude has a root
	inBody?: boolean;
}

interface Page {
	seed: number;
	sheets: Sheet[];
	elements: Element[];
	// imported stylesheets by file name
	files: Record<string, Statement[]>;
}

export { generatePage, renderPage, shrinkCandidates };
export type { Page, Statement, Element, Declaration };

const INLINE_TAGS = ["span", "a", "em", "b"];
const WORDS = ["lorem", "ipsum", "dolor", "sit", "amet"];
const CLASSES = ["a", "b", "c", "d"];
const COLORS = ["red", "blue", "lime", "rgb(1, 2, 3)", "transparent", "currentcolor"];
const CASCADE_KEYWORDS = ["inherit", "initial", "unset", "revert", "revert-layer"];
const INVALID_VALUES = ["bogus", "rgb(1,2,3,4,5)", "10bogus", "calc(1px + 1)", "rgb(1 2 3 / 50% 1)"];
// valid values spelled with escapes: bl\ue is blue, r\65 d is red
const ESCAPED_VALUES = ["bl\\ue", "r\\65 d", "\\red"];
const LENGTHS = ["0", "3px", "7px", "1em", "5%", "auto"];
const MEDIA = ["screen", "print", "(min-width: 100px)", "(max-width: 100px)", "not all", "all", "screen and (min-width: 1px)"];
const SUPPORTS = ["(display: grid)", "(display: bogus)", "selector(:has(a))", "not (color: red)", "(--x: 1)", "selector(:bogus)"];
const CONTAINERS = ["(min-width: 1px)", "(max-width: 1px)", "cq (min-width: 1px)"];
const LAYER_NAMES = ["a", "b", "c", "a.b", "b.c"];
const PSEUDO_CLASSES = [
	":first-child", ":last-child", ":nth-child(2n+1)", ":nth-child(2 of .a)", ":nth-last-child(1)", ":only-child", ":empty",
	":not(.a)", ":not(.a, .b)", ":is(.a, #ID)", ":where(.a)", ":has(> .b)", ":has(+ .b)", ":has(.c)", ":lang(en)", ":root",
	":hover", ":focus-within", ":nth-of-type(odd)", ":first-of-type", ":any-link", ":link", ":dir(ltr)", ":is(:hover, .a)",
	":not(:hover)", ":where(:not(.a))", ":defined", ":is(.b)", ":not(#ID)", ":has(:not(.a))", ":nth-child(odd of :not(.c))"
];
const ATTRIBUTE_SELECTORS = ["[data-k]", "[data-k=\"v\"]", "[class]", "[lang|=\"en\"]", "[title]", "[class~=\"a\"]", "[id]", "[data-k=\"V\" i]", "[lang=\"\"]", "[class=\"\"]", "[hidden]"];
const NESTED_SELECTORS = ["& .a", "&.b", ".c &", "& > p", "&:not(.d)", ":is(&) .a", ".a", "+ .b", "& + .a", "&:first-child", "& &", "&::before"];
const SCOPED_SELECTORS = [":scope", ":scope > *", "& .a", "> .b", ".a", "p", ":scope .c", "& + .a"];
const SCOPE_PRELUDES = ["(.a)", "(.b) to (.c)", "(#ID)", "(.a, .b)", "(.a:not(.b))", "(div) to (span)", "(.a) to (:scope > *)", ""];
const CONTEXT_FREE_PREFIXES = ["", "", "", "", "html ", ":root ", "body > ", "* "];

const MAX_ELEMENTS = 22;
const MAX_DEPTH = 3;

// Constructs the capture is known to get wrong, each pinned by a case in fuzzer-findings.ts, kept
// out of the random pages until the fix lands so that a failure here is news. Turn one on once
// its case passes, or to measure how often the pages hit it.
const KNOWN_BUGS = {
	// the HTML minifier removes an empty class, id, style, lang or dir, which selectors can see
	emptyAttributes: false,
	// a backslash before a letter that is not a hex digit, `bl\ue`, was read as an invalid escape
	letterEscapes: true,
	// hidden="until-found" was saved as hidden
	hiddenUntilFound: true,
	// a @scope without a prelude nested in a style rule is scoped to the stylesheet's parent by
	// Chrome, and the pass scopes it to the parent rule's elements
	nestedImplicitScope: false,
	// the rules of a @scope nested in a style rule are removed
	nestedScope: false,
	// a rule nested in a scope-relative rule, one starting with a combinator, is removed
	scopeRelativeNesting: false,
	// a selector whose subject is a bare pseudo-element, `.a ~ ::before`, used to be removed
	barePseudoElement: true,
	// a :last-child, :nth-last-child or :only-child rule on the body's last element was pruned as
	// matching nothing while the capture appended its working style element to the body
	lastChild: true,
	// :defined is rewritten as a pseudo-class that always matches, which used to take one class off
	// the specificity of its rule
	definedPseudo: true,
	// an element with opacity: 0 or visibility: hidden and a box of no size is removed as hidden,
	// although the box still takes room: an inline-block holds its line, a block lets margins through
	invisibleEmptyBoxes: false,
	// an @import after a layer statement that follows another @import is ignored by Chrome; no
	// longer inlined, but turned on it changes the pages of the runner's seeds, and seed 124 then
	// fails on the "print style in the body" case
	importAfterLayerStatement: false,
	// a @layer statement nested in a style rule is invalid and sets no order, but the pass counts it
	nestedLayerStatement: false
};

// The stylesheet every page starts with: a generated rule can match the head's elements or a
// style element, and a `display` on a style element renders its text, whose length the capture
// changes. The rule outranks anything generated, so that an `all: unset !important` does not undo
// it: important, in the first layer declared, which important declarations rank highest, with a
// specificity no generated selector reaches.
const HEAD_RULE = "@layer _head{:is(head,head *,style,link,script,template):not(#_#_#_#_#_#_#_#_){display:none!important}}";

// mulberry32
class Random {
	#state: number;

	constructor(seed: number) {
		this.#state = seed >>> 0;
	}

	next(): number {
		this.#state = (this.#state + 0x6D2B79F5) >>> 0;
		let value = this.#state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	}

	// an integer in [0, n)
	int(n: number): number {
		return Math.floor(this.next() * n);
	}

	chance(probability: number): boolean {
		return this.next() < probability;
	}

	pick<T>(items: T[]): T {
		return items[this.int(items.length)];
	}

	// picks by weight, from [weight, item] pairs
	weighted<T>(entries: [number, T][]): T {
		let remaining = this.next() * entries.reduce((sum, [weight]) => sum + weight, 0);
		for (const [weight, item] of entries) {
			remaining -= weight;
			if (remaining < 0) {
				return item;
			}
		}
		return entries[entries.length - 1][1];
	}
}

interface Context {
	random: Random;
	ids: string[];
	files: Record<string, Statement[]>;
	// the statement being generated is inside a style rule, where & and relative selectors mean something
	nested: boolean;
	// inside a @scope block, where :scope and & name its root
	scoped: boolean;
	// at the top level of a stylesheet, the only place an @import is allowed
	top: boolean;
	depth: number;
}

// ---- markup

// Siblings at one level of the tree, each with its subtree. `ids` collects the ids given out, for
// the selectors to use; `count.left` is the budget of elements left for the whole page, shared by
// every level and spent as they are made; `inline` says the parent allows inline children only,
// which keeps the HTML parser from reshaping the tree.
function generateElements(random: Random, ids: string[], count: { left: number }, depth: number, inline: boolean): Element[] {
	const elements = [];
	const siblings = depth === 0 ? 2 + random.int(4) : random.int(4);
	for (let index = 0; index < siblings && count.left > 0; index++) {
		count.left--;
		const tag = inline ? random.pick(INLINE_TAGS) : random.weighted([[4, "div"], [2, "p"], [1, "section"], [1, "ul"], [1, "li"], [2, "span"], [1, "a"], [1, "h2"]]);
		const inlineOnly = inline || tag === "p" || tag === "h2" || INLINE_TAGS.includes(tag);
		const element: Element = {
			tag,
			attributes: generateAttributes(random, ids),
			style: random.chance(0.15) ? generateDeclarations(random, 1 + random.int(2), false) : [],
			text: random.weighted([[7, random.pick(WORDS)], [1, " "], [2, ""]]),
			children: depth < MAX_DEPTH ? generateElements(random, ids, count, depth + 1, inlineOnly) : []
		};
		if (random.chance(0.1) && !inlineOnly) {
			element.style.push({ property: "container-type", value: "inline-size", important: false });
		}
		elements.push(element);
	}
	return elements;
}

// The attributes of one element, the ones selectors look at: classes, an id added to `ids`, data,
// language, direction, title, hidden and href, each sometimes empty.
function generateAttributes(random: Random, ids: string[]): Record<string, string> {
	const attributes: Record<string, string> = {};
	const empty = KNOWN_BUGS.emptyAttributes ? [""] : [];
	if (random.chance(0.6)) {
		attributes.class = random.chance(0.12) && empty.length ? "" : [...new Set(Array.from({ length: 1 + random.int(3) }, () => random.pick(CLASSES)))].join(" ");
	}
	if (random.chance(0.25)) {
		const id = random.chance(0.12) && empty.length ? "" : "i" + ids.length;
		attributes.id = id;
		if (id) {
			ids.push(id);
		}
	}
	if (random.chance(0.2)) {
		attributes["data-k"] = random.pick(["v", "V", ""]);
	}
	if (random.chance(0.1)) {
		attributes.lang = random.pick(["en", "fr", ...empty]);
	}
	if (random.chance(0.08)) {
		attributes.title = random.pick(["t", ""]);
	}
	if (random.chance(0.05)) {
		attributes.dir = random.pick(["rtl", "ltr", ...empty]);
	}
	if (random.chance(0.05)) {
		attributes.hidden = random.pick(["", ...(KNOWN_BUGS.hiddenUntilFound ? ["until-found"] : [])]);
	}
	if (random.chance(0.08)) {
		attributes.href = random.pick(["#", ""]);
	}
	return attributes;
}

// ---- declarations

// `count` declarations, led by a `content` when the rule is for a pseudo-element, which has no
// box without one.
function generateDeclarations(random: Random, count: number, pseudoElement: boolean): Declaration[] {
	const declarations = [];
	if (pseudoElement) {
		declarations.push({ property: "content", value: "\"x\"", important: false });
	}
	for (let index = 0; index < count; index++) {
		declarations.push(generateDeclaration(random));
	}
	return declarations;
}

function generateDeclaration(random: Random): Declaration {
	const [property, values] = random.weighted<[string, string[]]>([
		[10, ["color", COLORS]],
		[4, ["background-color", COLORS]],
		[2, ["background", ["lime", "none", "red", "transparent", "var(--c)", "rgb(1 2 3 / 50%)"]]],
		[3, ["margin-left", LENGTHS]],
		[2, ["margin-inline-start", LENGTHS]],
		[1, ["margin-inline", ["1px 2px", "0", "4px"]]],
		[2, ["margin", ["1px 2px 3px 4px", "0", "5px", "auto"]]],
		[1, ["padding-left", LENGTHS]],
		[1, ["padding", ["1px", "0 2px"]]],
		[2, ["border-left-color", COLORS]],
		[1, ["border-color", COLORS]],
		[1, ["border", ["1px solid red", "2px dotted blue", "none"]]],
		[1, ["border-inline-start-color", COLORS]],
		[2, ["font-size", ["10px", "20px", "larger", "1.5em"]]],
		[2, ["font-weight", ["bold", "400", "bolder", "lighter", "700"]]],
		[1, ["font", ["italic 13px serif", "bold 11px sans-serif", "menu"]]],
		[1, ["text-decoration-color", COLORS]],
		[1, ["text-decoration", ["underline red", "none", "line-through"]]],
		[1, ["text-decoration-line", ["underline", "none", "overline"]]],
		[2, ["display", ["block", "inline", "inline-block", "flex", "contents", "list-item", "none"]]],
		[1, ["visibility", KNOWN_BUGS.invisibleEmptyBoxes ? ["hidden", "visible", "collapse"] : ["visible"]]],
		[3, ["--c", ["red", "blue", "bogus", "initial", "inherit", "revert-layer", "unset", " ", "var(--d)", "var(--d, lime)"]]],
		[2, ["--d", ["lime", "5px", "red"]]],
		[1, ["all", CASCADE_KEYWORDS]],
		[1, ["opacity", KNOWN_BUGS.invisibleEmptyBoxes ? ["0.5", "1", "0"] : ["0.5", "1"]]],
		[1, ["width", ["50px", "50%", "auto", "min-content"]]],
		[2, ["white-space", ["pre", "normal", "nowrap", "pre-wrap", "break-spaces", "pre-line"]]],
		[1, ["text-align", ["center", "end", "start"]]],
		[1, ["letter-spacing", ["2px", "normal"]]],
		[1, ["outline", ["2px solid red", "none"]]],
		[1, ["list-style", ["square", "none", "inside"]]],
		[1, ["color", ["var(--c)", "var(--c, blue)", "var(--undefined)", "var(--undefined, red)"]]]
	]);
	const value = property.startsWith("--") ? random.pick(values) : random.weighted([
		[10, random.pick(values)],
		[2, random.pick(CASCADE_KEYWORDS)],
		[1, random.pick(INVALID_VALUES)],
		[KNOWN_BUGS.letterEscapes && property === "color" ? 1 : 0, random.pick(ESCAPED_VALUES)]
	]);
	return { property, value, important: random.chance(0.15) };
}

// ---- selectors

// One compound selector; the `subject` compound, the last of a complex selector, may end in a
// pseudo-element.
function generateCompound(context: Context, subject: boolean): string {
	const { random } = context;
	let compound = random.weighted([[4, ""], [3, random.pick(["div", "p", "span", "li", "a", "section", "h2", "em", "b", "ul"])], [1, "*"]]);
	for (let index = random.weighted([[3, 0], [4, 1], [1, 2]]); index > 0; index--) {
		compound += "." + random.pick(CLASSES);
	}
	if (random.chance(0.12) && context.ids.length) {
		compound += "#" + random.pick(context.ids);
	}
	if (random.chance(0.15)) {
		compound += random.pick(ATTRIBUTE_SELECTORS);
	}
	if (random.chance(0.3)) {
		const pseudoClasses = PSEUDO_CLASSES.filter(pseudoClass =>
			(KNOWN_BUGS.lastChild || !/^:(last-child|nth-last-child|only-child)/.test(pseudoClass)) && (KNOWN_BUGS.definedPseudo || pseudoClass !== ":defined"));
		compound += random.pick(pseudoClasses).replace("#ID", "#" + (context.ids.length ? random.pick(context.ids) : "none"));
	}
	if (subject && random.chance(0.08)) {
		compound = (compound || (KNOWN_BUGS.barePseudoElement ? "" : "*")) + random.pick(["::before", "::after", "::first-line", "::first-letter", "::marker"]);
	}
	return compound || "*";
}

// A complex selector in the context's terms: with & or relative inside a style rule, with :scope
// or & inside @scope, compounds and combinators otherwise.
function generateSelector(context: Context): string {
	const { random } = context;
	if (context.nested && random.chance(0.6)) {
		return random.pick(NESTED_SELECTORS);
	}
	if (context.scoped && random.chance(0.4)) {
		return random.pick(SCOPED_SELECTORS);
	}
	const compounds = 1 + random.weighted([[5, 0], [3, 1], [1, 2]]);
	let selector = random.pick(CONTEXT_FREE_PREFIXES);
	for (let index = 0; index < compounds; index++) {
		if (index) {
			selector += random.weighted([[4, " "], [2, " > "], [1, " + "], [1, " ~ "]]);
		}
		selector += generateCompound(context, index === compounds - 1);
	}
	return selector;
}

// ---- statements

// A style rule, sometimes with nested rules and at-rules and declarations after them.
function generateRule(context: Context): Rule {
	const { random } = context;
	const selectors = Array.from({ length: random.weighted([[6, 1], [2, 2], [1, 3]]) }, () => generateSelector(context));
	const pseudoElement = selectors.some(selector => /::(before|after)$/.test(selector));
	const relative = context.scoped && selectors.some(selector => /^[>+~]/.test(selector));
	const rule: Rule = { kind: "rule", selectors, declarations: generateDeclarations(random, 1 + random.int(3), pseudoElement), nested: [], trailing: [] };
	if (context.depth < MAX_DEPTH && !pseudoElement && (!relative || KNOWN_BUGS.scopeRelativeNesting) && random.chance(0.3)) {
		const nestedContext = { ...context, nested: true, top: false, depth: context.depth + 1 };
		rule.nested = Array.from({ length: 1 + random.int(2) }, () => random.chance(0.8) ? generateRule(nestedContext) : generateBlock(nestedContext));
		if (random.chance(0.5)) {
			rule.trailing = generateDeclarations(random, 1 + random.int(2), false);
		}
	}
	return rule;
}

// A grouping at-rule, @layer, @media, @supports, @scope or @container, with statements inside.
function generateBlock(context: Context): Block {
	const { random } = context;
	const innerContext = { ...context, top: false, depth: context.depth + 1 };
	const [prelude, statementsContext] = random.weighted<[string, Context]>([
		[4, ["@layer " + (random.chance(0.25) ? "" : random.pick(LAYER_NAMES)), innerContext]],
		[3, ["@media " + random.pick(MEDIA), innerContext]],
		[2, ["@supports " + random.pick(SUPPORTS), innerContext]],
		[context.nested && !KNOWN_BUGS.nestedScope ? 0 : 3, ["@scope " + random.pick(context.nested && !KNOWN_BUGS.nestedImplicitScope ? SCOPE_PRELUDES.filter(Boolean) : SCOPE_PRELUDES).replace("#ID", "#" + (context.ids.length ? random.pick(context.ids) : "none")), { ...innerContext, scoped: true }]],
		[1, ["@container " + random.pick(CONTAINERS), innerContext]]
	]);
	const statements = context.depth >= MAX_DEPTH ? [generateRule(statementsContext)] : generateStatements(statementsContext, 1 + random.int(3));
	return { kind: "block", prelude: prelude.trim(), statements };
}

// An @import of a new file, generated into `context.files`, with layer, supports and media
// qualifiers at random.
function generateImport(context: Context): Line {
	const { random } = context;
	const name = "f" + Object.keys(context.files).length + ".css";
	context.files[name] = [];
	const fileContext = { ...context, nested: false, scoped: false, top: true, depth: context.depth + 1 };
	context.files[name] = generateStatements(fileContext, 1 + random.int(3));
	let text = "@import " + (random.chance(0.3) ? "\"" + name + "\"" : "url(" + name + ")");
	if (random.chance(0.35)) {
		text += " layer" + (random.chance(0.7) ? "(" + random.pick(LAYER_NAMES) + ")" : "");
	}
	if (random.chance(0.25)) {
		// supports() takes a whole condition, so a condition that is itself parenthesized is wrapped
		// again: supports((display: grid)), supports(not (color: red)), supports(selector(:has(a)))
		text += " supports(" + random.pick(SUPPORTS) + ")";
	}
	if (random.chance(0.25)) {
		text += " " + random.pick(MEDIA);
	}
	return { kind: "line", text: text + ";" };
}

// `count` rules and blocks, preceded at the top of a sheet by a layer statement and imports when
// the dice say so.
function generateStatements(context: Context, count: number): Statement[] {
	const { random } = context;
	const statements: Statement[] = [];
	const layerStatement = (): Line => ({ kind: "line", text: "@layer " + [...new Set([random.pick(LAYER_NAMES), random.pick(LAYER_NAMES)])].join(", ") + ";" });
	if ((!context.nested || KNOWN_BUGS.nestedLayerStatement) && random.chance(0.15)) {
		statements.push(layerStatement());
	}
	// an @import is only allowed at the top of a stylesheet, before every rule but a layer
	// statement; an imported file imports in turn, two levels deep at most
	if (context.top && context.depth < 3) {
		while (random.chance(0.25)) {
			statements.push(generateImport(context));
			if (KNOWN_BUGS.importAfterLayerStatement && random.chance(0.3)) {
				statements.push(layerStatement());
			}
		}
	}
	for (let index = 0; index < count; index++) {
		// a @layer statement is only valid at the top level; nested in a style rule it is dropped
		// by the browser, which the pass gets wrong, so the pages leave it out there
		const lineWeight = context.nested && !KNOWN_BUGS.nestedLayerStatement ? 0 : 1;
		statements.push(random.weighted<() => Statement>([
			[6, () => generateRule(context)],
			[3, () => generateBlock(context)],
			[lineWeight, () => ({ kind: "line", text: "@layer " + random.pick(LAYER_NAMES) + ";" })]
		])());
	}
	return statements;
}

// ---- rendering

function renderDeclarations(declarations: Declaration[]): string {
	return declarations.map(declaration => declaration.property + ":" + declaration.value + (declaration.important ? " !important" : "")).join(";");
}

function renderStatement(statement: Statement): string {
	switch (statement.kind) {
		case "line":
			return statement.text;
		case "block":
			return statement.prelude + "{" + statement.statements.map(renderStatement).join("") + "}";
		default: {
			const parts = [renderDeclarations(statement.declarations), ...statement.nested.map(renderStatement), renderDeclarations(statement.trailing)];
			return statement.selectors.join(",") + "{" + parts.filter(Boolean).join(";") + "}";
		}
	}
}

function renderElement(element: Element): string {
	const attributes = Object.entries(element.attributes).map(([name, value]) => " " + name + "=\"" + value + "\"").join("");
	const style = element.style.length ? " style=\"" + renderDeclarations(element.style) + "\"" : "";
	return "<" + element.tag + attributes + style + ">" + element.text + element.children.map(renderElement).join("") + "</" + element.tag + ">";
}

function renderSheet(sheet: Sheet): string {
	return "<style" + (sheet.media ? " media=\"" + sheet.media + "\"" : "") + ">" + sheet.statements.map(renderStatement).join("") + "</style>";
}

// The page as HTML with the files its imports name.
function renderPage(page: Page): { html: string, files: Record<string, string> } {
	const head = "<style>" + HEAD_RULE + "</style>" + page.sheets.filter(sheet => !sheet.inBody).map(renderSheet).join("");
	const body = page.sheets.filter(sheet => sheet.inBody).map(renderSheet).join("") + page.elements.map(renderElement).join("");
	const files: Record<string, string> = {};
	Object.entries(page.files).forEach(([name, statements]) => files[name] = statements.map(renderStatement).join(""));
	return { html: "<!DOCTYPE html><html><head>" + head + "</head><body>" + body + "</body></html>", files };
}

// ---- shrinking

// Every page one removal away from this one, smallest removals first within a part: a statement,
// a declaration, a selector of a list, an element with its subtree or replaced by its children,
// an attribute, a text, a sheet. The page is cloned for each, so a candidate can be kept as is.
function* shrinkCandidates(page: Page): Generator<Page> {
	for (let index = 0; index < page.sheets.length; index++) {
		if (page.sheets.length > 1) {
			yield edit(page, copy => copy.sheets.splice(index, 1));
		}
		if (page.sheets[index].media || page.sheets[index].inBody) {
			yield edit(page, copy => { delete copy.sheets[index].media; delete copy.sheets[index].inBody; });
		}
		yield* shrinkStatements(page, copy => copy.sheets[index].statements);
	}
	for (const name of Object.keys(page.files)) {
		yield* shrinkStatements(page, copy => copy.files[name]);
	}
	yield* shrinkElements(page, copy => copy.elements);
}

function* shrinkStatements(page: Page, locate: (copy: Page) => Statement[]): Generator<Page> {
	const statements = locate(page);
	for (let index = 0; index < statements.length; index++) {
		yield edit(page, copy => locate(copy).splice(index, 1));
		const statement = statements[index];
		if (statement.kind === "block") {
			yield edit(page, copy => locate(copy).splice(index, 1, ...(locate(copy)[index] as Block).statements));
			yield* shrinkStatements(page, copy => (locate(copy)[index] as Block).statements);
		} else if (statement.kind === "rule") {
			for (let declaration = 0; declaration < statement.declarations.length; declaration++) {
				yield edit(page, copy => (locate(copy)[index] as Rule).declarations.splice(declaration, 1));
			}
			for (let declaration = 0; declaration < statement.trailing.length; declaration++) {
				yield edit(page, copy => (locate(copy)[index] as Rule).trailing.splice(declaration, 1));
			}
			if (statement.selectors.length > 1) {
				for (let selector = 0; selector < statement.selectors.length; selector++) {
					yield edit(page, copy => (locate(copy)[index] as Rule).selectors.splice(selector, 1));
				}
			}
			yield* shrinkStatements(page, copy => (locate(copy)[index] as Rule).nested);
		}
	}
}

function* shrinkElements(page: Page, locate: (copy: Page) => Element[]): Generator<Page> {
	const elements = locate(page);
	for (let index = 0; index < elements.length; index++) {
		yield edit(page, copy => locate(copy).splice(index, 1));
		const element = elements[index];
		if (element.children.length) {
			yield edit(page, copy => locate(copy).splice(index, 1, ...locate(copy)[index].children));
		}
		for (const name of Object.keys(element.attributes)) {
			yield edit(page, copy => delete locate(copy)[index].attributes[name]);
		}
		for (let declaration = 0; declaration < element.style.length; declaration++) {
			yield edit(page, copy => locate(copy)[index].style.splice(declaration, 1));
		}
		if (element.text) {
			yield edit(page, copy => locate(copy)[index].text = "");
		}
		yield* shrinkElements(page, copy => locate(copy)[index].children);
	}
}

function edit(page: Page, change: (copy: Page) => unknown): Page {
	const copy = structuredClone(page);
	change(copy);
	return copy;
}

// ---- the page

function generatePage(seed: number): Page {
	const random = new Random(seed);
	const ids: string[] = [];
	const elements = generateElements(random, ids, { left: 6 + random.int(MAX_ELEMENTS - 6) }, 0, false);
	const context: Context = { random, ids, files: {}, nested: false, scoped: false, top: true, depth: 0 };
	const sheets: Sheet[] = Array.from({ length: 1 + random.weighted([[5, 0], [3, 1], [1, 2]]) }, () => {
		const sheet: Sheet = { statements: generateStatements(context, 2 + random.int(7)) };
		if (random.chance(0.15)) {
			sheet.media = random.pick(["screen", "print", "all", "(min-width: 1px)"]);
		}
		if (random.chance(0.12)) {
			sheet.inBody = true;
		}
		return sheet;
	});
	return { seed, sheets, elements, files: context.files };
}

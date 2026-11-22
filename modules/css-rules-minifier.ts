/*
 * Copyright 2010-2025 Gildas Lormeau
 * contact : gildas.lormeau <at> gmail.com
 * 
 * This file is part of SingleFile.
 *
 *   The code in this file is free software: you can redistribute it and/or 
 *   modify it under the terms of the GNU Affero General Public License 
 *   (GNU AGPL) as published by the Free Software Foundation, either version 3
 *   of the License, or (at your option) any later version.
 * 
 *   The code in this file is distributed in the hope that it will be useful, 
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of 
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero 
 *   General Public License for more details.
 *
 *   As additional permission under GNU AGPL version 3 section 7, you may 
 *   distribute UNMODIFIED VERSIONS OF THIS file without the copy of the GNU 
 *   AGPL normally required by section 4, provided you include this license 
 *   notice and a URL through which recipients can access the Corresponding 
 *   Source.
 */

import * as cssTree from "./../vendor/css-tree.js";
import type { CssNodeProbe, StylesheetInfo, StylesheetKey, Stylesheets } from "./../core/types.ts";
import type { ScopePrelude, ScopePreludeSelector } from "./css-scope-prelude-parser.ts";
import { computeMaxSpecificity, PSEUDO_ELEMENT_SYNONYMS } from "./css-specificity.ts";
import type { Specificity } from "./css-specificity.ts";
import { parsePrelude } from "./css-scope-prelude-parser.ts";
import { sanitizeSelector, matchUnqueryableAttributeSelector, matchUnqueryablePseudoClass } from "./css-selector-sanitizer.ts";
import { ESCAPE_CHARACTER, decodeIdentifier, decodeName } from "./css-identifier.ts";

const DEBUG = false;

const FUNCTIONAL_PSEUDO_CLASS_NAMES = new Set(["not", "is", "where", "has", "nth-child", "nth-last-child"]);
const MEDIA_AT_RULE_NAME = "media";
const SUPPORTS_AT_RULE_NAME = "supports";
const CERTAIN_CONDITIONAL_AT_RULE_NAMES = new Set(["container"]);
const RULE_TYPE = "Rule";
const AT_RULE_TYPE = "Atrule";
const NESTING_SELECTOR_TYPE = "NestingSelector";
const PSEUDO_CLASS_SELECTOR_TYPE = "PseudoClassSelector";
const ATTRIBUTE_SELECTOR_TYPE = "AttributeSelector";
const DECLARATION_TYPE = "Declaration";
const WHITESPACE_TYPE = "WhiteSpace";
const RAW_TYPE = "Raw";
const VALUE_TYPE = "Value";
const IDENTIFIER_TYPE = "Identifier";
const PSEUDO_ELEMENT_SELECTOR_TYPE = "PseudoElementSelector";
const SELECTOR_TYPE = "Selector";
const LAYER_NAME = "layer";
const SCOPE_NAME = "scope";
const UNCONDITIONAL_AT_RULE_NAMES = new Set([LAYER_NAME, SCOPE_NAME]);
const NESTED_GROUP_RULE_NAMES = new Set([MEDIA_AT_RULE_NAME, SUPPORTS_AT_RULE_NAME, "container", LAYER_NAME, SCOPE_NAME, "starting-style"]);
const IMPORT_NAME = "import";
const FONT_FACE_NAME = "font-face";
const KEYFRAMES_NAME = "keyframes";
const COMBINATOR_NAME = "Combinator";
const TYPE_SELECTOR_TYPE = "TypeSelector";
const STYLE_ATTRIBUTE_NAME = "style";
const SELECTOR_LIST_CONTEXT = "selectorList";
const SCOPE_PRELUDE_OPTIONS = { context: "atrulePrelude", atrule: SCOPE_NAME };
const STYLESHEET_CONTEXT = "stylesheet";
const SELECTOR_CONTEXT = "selector";
const DECLARATION_LIST_CONTEXT = "declarationList";
const UNKNOWN_PROPERTY_ERROR_NAME = "SyntaxReferenceError";
const VALUE_MISMATCH_ERROR_NAME = "SyntaxMatchError";
const VAR_FUNCTION_NAME = "var";
const FUNCTION_TYPE = "Function";
const VALIDITY_VALID = "valid";
const VALIDITY_UNKNOWN = "unknown";
const VALIDITY_INVALID = "invalid";
const PARSE_CSS_ERROR_MESSAGE = "Failed to parse CSS";
const QSA_ERROR_MESSAGE = "Failed to match selector";
const PRELUDE_SEPARATOR = ",";
const DECLARATION_SEPARATOR = ":";
const IS_PSEUDO_CLASS_PREFIX = ":is(";
const IS_PSEUDO_CLASS_SUFFIX = ")";
const NO_ELEMENT_SELECTOR = ":not(*)";
const SCOPE_PSEUDO_CLASS = ":scope";
const SCOPE_PSEUDO_CLASS_NAME = "scope";
const SCOPE_ROOT_SELECTOR = ":where(:scope)";
const DESCENDANT_COMBINATOR = " ";
const NAMESPACE_SEPARATOR = "|";
const SELECTOR_SUPPORTS_PREFIX = "selector(";
const SELECTOR_SUPPORTS_SUFFIX = ")";
const VENDOR_PREFIX = "-";
const CUSTOM_PROPERTY_PREFIX = "--";
// a custom property name in a value or a prelude, made of the code points of a CSS identifier: an ASCII
// letter, digit, - or _, a non-ASCII character, or an escape, which is a hex code with the whitespace
// that may end it, or any other character
const CUSTOM_PROPERTY_NAME_TEST = /--(?:[\w-]|[\u0080-\uFFFF]|\\(?:[0-9a-fA-F]{1,6}[ \t\n\r\f]?|[^\n\r\f0-9a-fA-F]))+/g;
const LAYER_NAME_SEPARATOR = ".";
const LAYER_NAME_KEY_SEPARATOR = "\u0000";
const CONTEXT_KEY_SEPARATOR = "|";
const REVERT_RULE_KEYWORD = "revert-rule";
const REVERT_LAYER_KEYWORDS = ["revert-layer", REVERT_RULE_KEYWORD];
const REVERT_LAYER_TEST = /(^|[^-\w])revert-(layer|rule)([^-\w]|$)/i;
const SCOPE_OR_NAMED_LAYER_TEST = /@scope\b|@layer\s+[^\s{;]/i;
const NAMESPACE_AT_RULE_NAME = "namespace";
const URL_TYPE = "Url";
const STRING_TYPE = "String";
const UNSCOPED_PROXIMITY = Infinity;
const BLOCK_OPEN = "{";
const BLOCK_CLOSE = "}";
const EMPTY_STRING = "";
const EMPTY_NESTED_RULE = "&{}";
const STYLE_TAG_NAME = "style";
const SHADOW_ROOT_SELECTOR = "template[shadowrootmode]";
const UNIVERSAL_SELECTOR = "*";
const NOT_PSEUDO_CLASS_NAME = "not";
const HAS_PSEUDO_CLASS_NAME = "has";
const SHADOW_ROOT_CONDITIONAL_AT_RULE_NAMES = new Set([MEDIA_AT_RULE_NAME, SUPPORTS_AT_RULE_NAME, "container", LAYER_NAME]);
const SHADOW_ROOT_REMOVABLE_AT_RULE_NAMES = new Set([MEDIA_AT_RULE_NAME, SUPPORTS_AT_RULE_NAME, "container"]);
const SHADOW_HOST_PSEUDO_CLASS_NAMES = new Set(["host", "host-context", SCOPE_PSEUDO_CLASS_NAME]);
const SHADOW_PSEUDO_ELEMENT_NAMES = new Set(["slotted", "part"]);
const SIBLING_COMBINATOR_NAMES = new Set(["+", "~"]);
const SIBLING_DEPENDENT_PSEUDO_CLASS_NAMES = new Set([
	"empty",
	"first-child",
	"last-child",
	"only-child",
	"first-of-type",
	"last-of-type",
	"only-of-type",
	"nth-child",
	"nth-last-child",
	"nth-of-type",
	"nth-last-of-type"
]);
const CSS_IMPORTANCE_NOT_IMPORTANT = 0;
const CSS_IMPORTANCE_IMPORTANT = 1;
const IMPORTANT_KEYWORD = "important";
const ANONYMOUS_LAYER_PREFIX = "\u0000";
const UNCERTAIN_LAYER_ORDER = null;
const UNDECLARED_LAYER_POSITION = Infinity;

interface ConditionalContext {
	name: string;
	prelude: string;
}

interface LayerContext {
	layerStack: string[];
	conditionalStack: ConditionalContext[];
	// inside a style rule with no @scope in between, where a @layer statement is invalid
	inStyleRule: boolean;
}

interface ScopeContext {
	id: number;
	rootElements: Set<Element>;
	stopElements: Map<Element, Set<Element>>;
	hasUnqueryableSelector: boolean;
	hasNestedUnqueryablePseudoClass: boolean;
}

// A shadow root stylesheet no other shadow root shares, and the templates of the shadow roots it styles.
interface ShadowRootStylesheet {
	stylesheet: cssTree.StyleSheet;
	roots: Set<Element>;
}

// Prelude selectors are list items; selectors rewritten against ancestors are standalone nodes.
type SelectorItem = cssTree.ListItem<cssTree.CssNode>;
type SelectorRef = { data: cssTree.CssNode };

// A selector's specificity and enclosing cascade context.
interface SelectorData {
	specificity: Specificity;
	rule: cssTree.Rule;
	layerStack: string[];
	scopeStack: ScopeContext[];
	conditionalStack: ConditionalContext[];
}

// A declaration whose value css-tree parsed, rather than kept as raw text.
type ValueDeclaration = cssTree.Declaration & { value: cssTree.Value };

// A declaration competing in an element's cascade. Inline declarations omit selector, order and
// proximity.
interface DeclarationItem {
	declaration: cssTree.ListItem<ValueDeclaration>;
	selector?: SelectorItem;
	specificity: Specificity;
	isInline: boolean;
	order?: number;
	proximity?: number;
	validity: string;
}

// A layer's first declaration order, overall and outside uncertain conditions.
interface LayerPosition {
	first: number;
	firstCertain: number;
}

// A root to query: the document, a shadow root or an element.
type QueryRoot = ParentNode & { documentElement?: Element; tagName?: string };

// Matches, cascade state and caches for one pass over a document.
interface DocContext {
	doc: Document;
	stats: { processed: number; discarded: number; discardedCustomProperties: number };
	matchedElements: Set<Element>;
	revertLayerElements: Set<Element>;
	revertLayerRules: WeakMap<cssTree.Rule, boolean>;
	revertLayerDeclarations: WeakMap<cssTree.ListItem<cssTree.Declaration>, boolean>;
	hasIndeterminateRevertLayer: boolean;
	matchedSelectors: Map<string, Element[]>;
	matchingSelectors: Map<Element, SelectorItem[]>;
	scopeProximities: Map<string, Map<Element, number>>;
	scopeProximityKeys: Map<SelectorItem, string>;
	layerDeclarationCounter: number;
	anonymousLayerCounter: number;
	layerOrder: Map<string, LayerPosition>;
	layerComparisons: Map<string, number | null>;
	selectorData: Map<SelectorItem, SelectorData>;
	selectorTexts: Map<cssTree.CssNode, string>;
	nestingParentTexts: Map<cssTree.CssNode, string>;
	nestingParentNodes: Map<string, cssTree.CssNode>;
	scopedSelectorTexts: Map<string, string>;
	shadowRootSelectorTexts: Map<string, string>;
	shadowRootMatches: Map<string, Set<Element> | null>;
	supportedSelectors: Map<string, boolean>;
	valueValidities: Map<cssTree.Value, string>;
	baselineValues: Map<cssTree.Value, boolean>;
	preludeTexts: Map<cssTree.CssNode, string>;
	rulesCounter: number;
	scopeIdCounter: number;
	normalizedSelectorText?: WeakMap<SelectorRef, string>;
}

// Context inherited from ancestor rules and the containing stylesheet.
interface ProcessingContext {
	ancestorsSelectors: (cssTree.SelectorList | cssTree.Raw)[];
	layerStack: string[];
	scopeStack: ScopeContext[];
	conditionalStack: ConditionalContext[];
	ownerElement: Element;
	hasDefaultNamespace: boolean;
	// the namespace prefixes the stylesheet declares, the default namespace as ""
	namespacePrefixes: Set<string>;
	hasUnqueryableSelector?: boolean;
	hasNestedUnqueryablePseudoClass?: boolean;
}

export {
	process,
	isUnsupportedPropertyValue,
	getValueValidity,
	VALIDITY_VALID,
	VALIDITY_UNKNOWN,
	VALIDITY_INVALID
};
export type {
	DocContext,
	SelectorRef
};

function isUnsupportedPropertyValue(property: string, value: cssTree.Value): boolean {
	const match = cssTree.lexer.matchProperty(property, value);
	return Boolean(!match.matched && match.error && match.error.name !== UNKNOWN_PROPERTY_ERROR_NAME);
}

function getValueValidity(property: string, value: cssTree.Value): string {
	const singleNode = value.children.size === 1 ? value.children.head.data : null;
	const name = singleNode && "name" in singleNode && typeof singleNode.name === "string" ? singleNode.name : null;
	if (globalThis.CSS && globalThis.CSS.supports) {
		let supported;
		try {
			supported = globalThis.CSS.supports(property, cssTree.generate(value));
		} catch {
			return VALIDITY_UNKNOWN;
		}
		return supported ? VALIDITY_VALID : VALIDITY_UNKNOWN;
	}
	const isVendorValue = Boolean(name && name.startsWith(VENDOR_PREFIX));
	if (cssTree.find(value, node => node.type === FUNCTION_TYPE && decodeName(node.name) === VAR_FUNCTION_NAME)) {
		return VALIDITY_VALID;
	}
	if (name && decodeIdentifier(name).toLowerCase() === REVERT_RULE_KEYWORD) {
		return VALIDITY_VALID;
	}
	let match;
	try {
		match = cssTree.lexer.matchProperty(property, decodeIdentifiers(value));
	} catch {
		return VALIDITY_UNKNOWN;
	}
	if (match.matched) {
		return VALIDITY_VALID;
	}
	if (match.error && match.error.name === VALUE_MISMATCH_ERROR_NAME && !isVendorValue && !property.startsWith(VENDOR_PREFIX)) {
		return VALIDITY_INVALID;
	}
	return VALIDITY_UNKNOWN;
}

// css-tree's lexer compares a keyword as it is spelled, after cutting off the `\9` and `\0` hacks
// of old Internet Explorers: it rejects `bl\ue`, which is `blue`, and accepts `red\9`, which is
// `red` and a tab, the reverse of a browser. So it is given a copy of the value with its
// identifiers decoded, the way a browser reads them; the value itself is saved as written.
function decodeIdentifiers(value: cssTree.Value): cssTree.Value {
	const decodedValue = cssTree.clone(value) as cssTree.Value;
	cssTree.walk(decodedValue, node => {
		if (node.type === IDENTIFIER_TYPE) {
			node.name = decodeIdentifier(node.name);
		}
	});
	return decodedValue;
}

function process(doc: Document, stylesheets: Stylesheets, styles?: Map<Element, cssTree.DeclarationList>, keepUnusedCustomProperties?: boolean): DocContext["stats"] {
	const docContext: DocContext = {
		doc,
		stats: { processed: 0, discarded: 0, discardedCustomProperties: 0 },
		matchedElements: new Set(),
		revertLayerElements: new Set(),
		revertLayerRules: new WeakMap(),
		revertLayerDeclarations: new WeakMap(),
		hasIndeterminateRevertLayer: false,
		matchedSelectors: new Map(),
		matchingSelectors: new Map(),
		scopeProximities: new Map(),
		scopeProximityKeys: new Map(),
		layerDeclarationCounter: 0,
		anonymousLayerCounter: 0,
		layerOrder: new Map(),
		layerComparisons: new Map(),
		selectorData: new Map(),
		selectorTexts: new Map(),
		nestingParentTexts: new Map(),
		nestingParentNodes: new Map(),
		scopedSelectorTexts: new Map(),
		shadowRootSelectorTexts: new Map(),
		shadowRootMatches: new Map(),
		supportedSelectors: new Map(),
		valueValidities: new Map(),
		baselineValues: new Map(),
		preludeTexts: new Map(),
		rulesCounter: 0,
		scopeIdCounter: 0
	};
	collectLayerOrder(stylesheets, docContext);
	minifyRules(stylesheets, docContext);
	computeCascade(docContext);
	if (!keepUnusedCustomProperties) {
		removeUnusedCustomProperties(stylesheets, styles, docContext);
	}
	removeEmptyRules(stylesheets, docContext);
	minifyShadowRootStylesheets(getShadowRootStylesheets(stylesheets), docContext);
	return docContext.stats;
}

function getShadowRootStylesheets(stylesheets: Stylesheets): ShadowRootStylesheet[] {
	const groups = new Map<string, { roots: Set<Element>, stylesheets: cssTree.StyleSheet[] }>();
	stylesheets.forEach((stylesheetInfo, key) => {
		const ownerElement = getStylesheetOwnerElement(key);
		if (!key.urlNode && ownerElement && ownerElement.localName === STYLE_TAG_NAME && stylesheetInfo.scoped && stylesheetInfo.scope) {
			const hostElement = stylesheetInfo.scope.parentElement;
			const groupKey = (hostElement ? hostElement.localName : EMPTY_STRING) + LAYER_NAME_KEY_SEPARATOR + ownerElement.textContent;
			let group = groups.get(groupKey);
			if (!group) {
				group = { roots: new Set(), stylesheets: [] };
				groups.set(groupKey, group);
			}
			group.roots.add(stylesheetInfo.scope);
			if (stylesheetInfo.stylesheet) {
				group.stylesheets.push(stylesheetInfo.stylesheet);
			}
		}
	});
	const shadowRootStylesheets: ShadowRootStylesheet[] = [];
	groups.forEach(group => {
		if (group.stylesheets.length === 1) {
			shadowRootStylesheets.push({ stylesheet: group.stylesheets[0], roots: group.roots });
		}
	});
	return shadowRootStylesheets;
}

function minifyShadowRootStylesheets(shadowRootStylesheets: ShadowRootStylesheet[], docContext: DocContext): void {
	shadowRootStylesheets.forEach(({ stylesheet, roots }) => {
		if (hasChildNodes(stylesheet)) {
			const { hasDefaultNamespace, namespacePrefixes } = namespaceContext(stylesheet.children);
			if (!hasDefaultNamespace) {
				removeUnmatchedShadowRootRules(stylesheet.children, roots, namespacePrefixes, docContext);
			}
		}
	});
}

function removeUnmatchedShadowRootRules(cssRules: cssTree.List<cssTree.CssNode>, roots: Set<Element>, namespacePrefixes: Set<string>, docContext: DocContext): void {
	for (let cssRule = cssRules.head; cssRule;) {
		const nextCssRule = cssRule.next;
		const ruleData = cssRule.data;
		let removed = false;
		if (ruleData.type === RULE_TYPE) {
			docContext.stats.processed++;
			removed = isShadowRootRuleUnmatched(ruleData, roots, namespacePrefixes, docContext);
		} else if (ruleData.type === AT_RULE_TYPE && hasChildNodes(ruleData.block)) {
			const atRuleName = decodeName(ruleData.name).toLowerCase();
			if (SHADOW_ROOT_CONDITIONAL_AT_RULE_NAMES.has(atRuleName)) {
				removeUnmatchedShadowRootRules(ruleData.block.children, roots, namespacePrefixes, docContext);
				removed = SHADOW_ROOT_REMOVABLE_AT_RULE_NAMES.has(atRuleName) && !hasChildNodes(ruleData.block);
			}
		}
		if (removed) {
			cssRules.remove(cssRule);
			docContext.stats.discarded++;
		}
		cssRule = nextCssRule;
	}
}

function isShadowRootRuleUnmatched(ruleData: cssTree.Rule, roots: Set<Element>, namespacePrefixes: Set<string>, docContext: DocContext): boolean {
	if (!hasChildNodes(ruleData.prelude) || !isPreludeSupported(ruleData.prelude, namespacePrefixes, docContext)) {
		return false;
	}
	for (let selector = (ruleData.prelude as cssTree.SelectorList).children.head; selector; selector = selector.next) {
		if (!hasChildNodes(selector.data) || !isShadowRootSelectorQueryable(selector.data) || analyzeSelector(selector.data, false).hasNestedUnqueryablePseudoClass) {
			return false;
		}
		const matchedRoots = getMatchedShadowRoots(getShadowRootSelectorText(sanitizeSelector(selector, docContext), docContext), docContext);
		if (!matchedRoots) {
			return false;
		}
		for (const root of matchedRoots) {
			if (roots.has(root)) {
				return false;
			}
		}
	}
	return true;
}

function isShadowRootSelectorQueryable(selector: cssTree.CssNode): boolean {
	let queryable = true;
	let functionalPseudoClassDepth = 0;
	let notPseudoClassDepth = 0;
	cssTree.walk(selector, {
		enter(node: cssTree.CssNode) {
			if (node.type === PSEUDO_ELEMENT_SELECTOR_TYPE) {
				if (SHADOW_PSEUDO_ELEMENT_NAMES.has(decodeName(node.name).toLowerCase())) {
					queryable = false;
				}
			} else if (node.type === PSEUDO_CLASS_SELECTOR_TYPE) {
				const name = decodeName(node.name).toLowerCase();
				if (SHADOW_HOST_PSEUDO_CLASS_NAMES.has(name) ||
					(functionalPseudoClassDepth && SIBLING_DEPENDENT_PSEUDO_CLASS_NAMES.has(name)) ||
					(notPseudoClassDepth && name === HAS_PSEUDO_CLASS_NAME)) {
					queryable = false;
				}
				if (node.children) {
					functionalPseudoClassDepth++;
					if (name === NOT_PSEUDO_CLASS_NAME) {
						notPseudoClassDepth++;
					}
				}
			} else if (node.type === NESTING_SELECTOR_TYPE) {
				queryable = false;
			} else if (node.type === COMBINATOR_NAME && (notPseudoClassDepth || (functionalPseudoClassDepth && SIBLING_COMBINATOR_NAMES.has(node.name)))) {
				// in the document, the content of a <template> has the ancestors of its host too, which
				// can only make a combinator inside :not() match less
				queryable = false;
			}
		},
		leave(node: cssTree.CssNode) {
			if (node.type === PSEUDO_CLASS_SELECTOR_TYPE && node.children) {
				functionalPseudoClassDepth--;
				if (decodeName(node.name).toLowerCase() === NOT_PSEUDO_CLASS_NAME) {
					notPseudoClassDepth--;
				}
			}
		}
	});
	return queryable;
}

function getShadowRootSelectorText(selectorText: string, docContext: DocContext): string {
	if (!docContext.shadowRootSelectorTexts.has(selectorText)) {
		const selector = parseCss(selectorText);
		let changed = false;
		if (hasChildNodes(selector)) {
			let lastSiblingCombinator: cssTree.ListItem<cssTree.CssNode>;
			for (let node = selector.children.head; node; node = node.next) {
				if (node.data.type === COMBINATOR_NAME && SIBLING_COMBINATOR_NAMES.has(node.data.name)) {
					lastSiblingCombinator = node;
				}
			}
			if (lastSiblingCombinator) {
				while (selector.children.head !== lastSiblingCombinator) {
					selector.children.remove(selector.children.head);
				}
				selector.children.remove(lastSiblingCombinator);
				changed = true;
			}
			for (let node = selector.children.head; node;) {
				const nextNode = node.next;
				if (node.data.type === PSEUDO_CLASS_SELECTOR_TYPE && SIBLING_DEPENDENT_PSEUDO_CLASS_NAMES.has(decodeName(node.data.name).toLowerCase())) {
					const startsCompound = !node.prev || node.prev.data.type === COMBINATOR_NAME;
					const endsCompound = !node.next || node.next.data.type === COMBINATOR_NAME;
					if (startsCompound && endsCompound) {
						selector.children.replace(node, parseCss(UNIVERSAL_SELECTOR).children.head);
					} else {
						selector.children.remove(node);
					}
					changed = true;
				}
				node = nextNode;
			}
		}
		docContext.shadowRootSelectorTexts.set(selectorText, changed ? cssTree.generate(selector) : selectorText);
	}
	return docContext.shadowRootSelectorTexts.get(selectorText);
}

function getMatchedShadowRoots(selectorText: string, docContext: DocContext): Set<Element> | null {
	if (!docContext.shadowRootMatches.has(selectorText)) {
		let matchedRoots: Set<Element> | null;
		try {
			matchedRoots = new Set();
			docContext.doc.querySelectorAll(selectorText).forEach(element => matchedRoots.add(element.closest(SHADOW_ROOT_SELECTOR)));
		} catch {
			matchedRoots = null;
		}
		docContext.shadowRootMatches.set(selectorText, matchedRoots);
	}
	return docContext.shadowRootMatches.get(selectorText);
}

function collectLayerOrder(stylesheets: Stylesheets, docContext: DocContext): void {
	stylesheets.forEach((stylesheetInfo, key) => {
		if (!stylesheetInfo.scoped && stylesheetInfo.stylesheet && !key.urlNode) {
			if (hasChildNodes(stylesheetInfo.stylesheet)) {
				collectStylesheetLayerOrder(stylesheetInfo.stylesheet.children, { layerStack: [], conditionalStack: getTopConditionalStack(stylesheetInfo), inStyleRule: false }, docContext);
			}
		}
	});
}

function getTopConditionalStack(stylesheetInfo: StylesheetInfo): ConditionalContext[] {
	return stylesheetInfo.mediaText ? [{ name: MEDIA_AT_RULE_NAME, prelude: stylesheetInfo.mediaText }] : [];
}

function minifyRules(stylesheets: Stylesheets, docContext: DocContext): void {
	stylesheets.forEach((stylesheetInfo, key) => {
		if (!stylesheetInfo.scoped && stylesheetInfo.stylesheet && !key.urlNode) {
			if (hasChildNodes(stylesheetInfo.stylesheet)) {
				minifyStylesheetRules(stylesheetInfo.stylesheet.children, stylesheets, {
					ancestorsSelectors: [],
					layerStack: [],
					scopeStack: [],
					conditionalStack: getTopConditionalStack(stylesheetInfo),
					ownerElement: getStylesheetOwnerElement(key),
					...namespaceContext(stylesheetInfo.stylesheet.children)
				}, docContext);
			}
		}
	});
}

function computeCascade(docContext: DocContext): void {
	const winningDeclarations = new Set<cssTree.ListItem<cssTree.Declaration>>();
	docContext.matchedElements.forEach(element => computeCascadedStylesForElement(element, winningDeclarations, docContext));
	if (!docContext.hasIndeterminateRevertLayer) {
		removeLosingDeclarations(winningDeclarations, docContext);
	}
}

function removeEmptyRules(stylesheets: Stylesheets, docContext: DocContext): void {
	stylesheets.forEach((stylesheetInfo, key) => {
		if (!stylesheetInfo.scoped && stylesheetInfo.stylesheet && !key.urlNode) {
			if (hasChildNodes(stylesheetInfo.stylesheet)) {
				removeStylesheetEmptyRules(stylesheetInfo.stylesheet.children, docContext);
			}
		}
	});
}

function collectStylesheetLayerOrder(cssRules: cssTree.List<cssTree.CssNode>, layerContext: LayerContext, docContext: DocContext): void {
	const { layerStack, conditionalStack, inStyleRule } = layerContext;
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		const ruleData = cssRule.data;
		if (ruleData.type === AT_RULE_TYPE && decodeName(ruleData.name) === LAYER_NAME) {
			collectStylesheetLayerRule(ruleData, layerContext, docContext);
		} else if (isImportRule(ruleData)) {
			collectImportLayerOrder(ruleData as cssTree.Atrule, layerContext, docContext);
		} else if (ruleData.type === AT_RULE_TYPE && hasChildNodes(ruleData.block)) {
			const newConditionalStack = buildConditionalStack(conditionalStack, ruleData, docContext);
			const newInStyleRule = inStyleRule && decodeName(ruleData.name) !== SCOPE_NAME;
			collectStylesheetLayerOrder(ruleData.block.children, { layerStack, conditionalStack: newConditionalStack, inStyleRule: newInStyleRule }, docContext);
		} else if (ruleData.type === RULE_TYPE && hasChildNodes(ruleData.block)) {
			collectStylesheetLayerOrder(ruleData.block.children, { ...layerContext, inStyleRule: true }, docContext);
		}
	}
}

function collectStylesheetLayerRule(ruleData: cssTree.Atrule, layerContext: LayerContext, docContext: DocContext): void {
	const { layerStack, conditionalStack, inStyleRule } = layerContext;
	if (ruleData.block) {
		const layerSegments = getLayerSegments(ruleData, docContext);
		registerLayerDeclaration(layerStack, layerSegments, conditionalStack, docContext);
		collectStylesheetLayerOrder(ruleData.block.children, { ...layerContext, layerStack: [...layerStack, ...layerSegments] }, docContext);
	} else if (ruleData.prelude && !inStyleRule) {
		getPreludeText(ruleData.prelude, docContext).split(PRELUDE_SEPARATOR).forEach(layerName => registerLayerDeclaration(layerStack, splitLayerName(layerName), conditionalStack, docContext));
	}
}

function collectImportLayerOrder(ruleData: cssTree.Atrule, layerContext: LayerContext, docContext: DocContext): void {
	const urlNode = ruleData.prelude.children.head.data as cssTree.Url | cssTree.StringNode;
	const conditionalStack = buildImportConditionalStack(layerContext.conditionalStack, urlNode);
	const layerSegments = getImportLayerSegments(ruleData, urlNode, docContext);
	let { layerStack } = layerContext;
	if (layerSegments) {
		registerLayerDeclaration(layerStack, layerSegments, conditionalStack, docContext);
		layerStack = [...layerStack, ...layerSegments];
	}
	collectStylesheetLayerOrder(urlNode.importedChildren, { layerStack, conditionalStack, inStyleRule: false }, docContext);
}

function getLayerSegments(ruleData: cssTree.Atrule, docContext: DocContext): string[] {
	if (!ruleData.layerSegments) {
		ruleData.layerSegments = ruleData.prelude ? splitLayerName(getPreludeText(ruleData.prelude, docContext)) : [createAnonymousLayerSegment(docContext)];
	}
	return ruleData.layerSegments;
}

function splitLayerName(layerName: string): string[] {
	const name = layerName.trim();
	const segments = [];
	let segment = EMPTY_STRING;
	for (let index = 0; index < name.length; index++) {
		const character = name.charAt(index);
		if (character === ESCAPE_CHARACTER && index + 1 < name.length) {
			segment += character + name.charAt(index + 1);
			index++;
		} else if (character === LAYER_NAME_SEPARATOR) {
			segments.push(decodeIdentifier(segment));
			segment = EMPTY_STRING;
		} else {
			segment += character;
		}
	}
	segments.push(decodeIdentifier(segment));
	return segments;
}

function createAnonymousLayerSegment(docContext: DocContext): string {
	return ANONYMOUS_LAYER_PREFIX + docContext.anonymousLayerCounter++;
}

function buildConditionalStack(conditionalStack: ConditionalContext[], ruleData: cssTree.Atrule, docContext: DocContext): ConditionalContext[] {
	const isConditional = !UNCONDITIONAL_AT_RULE_NAMES.has(decodeName(ruleData.name));
	return isConditional
		? [...conditionalStack, { name: ruleData.name, prelude: getPreludeText(ruleData.prelude, docContext) }]
		: conditionalStack;
}

function buildImportConditionalStack(conditionalStack: ConditionalContext[], urlNode: cssTree.Url | cssTree.StringNode): ConditionalContext[] {
	const importConditionalStack = [...conditionalStack];
	if (urlNode.importedMediaText) {
		importConditionalStack.push({ name: MEDIA_AT_RULE_NAME, prelude: urlNode.importedMediaText });
	}
	if (urlNode.importedSupportsCondition !== undefined) {
		importConditionalStack.push({ name: SUPPORTS_AT_RULE_NAME, prelude: urlNode.importedSupportsCondition });
	}
	return importConditionalStack;
}

function getImportLayerSegments(ruleData: cssTree.Atrule, urlNode: cssTree.Url | cssTree.StringNode, docContext: DocContext): string[] {
	if (urlNode.importedLayerName !== undefined) {
		return splitLayerName(urlNode.importedLayerName);
	}
	if (!urlNode.anonymousLayerSegments) {
		const layerKeyword = cssTree.find(ruleData.prelude, node => node.type === IDENTIFIER_TYPE && decodeName(node.name) === LAYER_NAME);
		urlNode.anonymousLayerSegments = layerKeyword ? [createAnonymousLayerSegment(docContext)] : null;
	}
	return urlNode.anonymousLayerSegments;
}

function isImportRule(ruleData: cssTree.CssNode): boolean {
	return ruleData.type === AT_RULE_TYPE && decodeName(ruleData.name) === IMPORT_NAME && hasChildNodes(ruleData.prelude) && Boolean((ruleData.prelude.children.head.data as cssTree.Url).importedChildren);
}

function registerLayerDeclaration(layerStack: string[], layerSegments: string[], conditionalStack: ConditionalContext[], docContext: DocContext): void {
	const position = docContext.layerDeclarationCounter++;
	const certain = !conditionalStack.some(context => !CERTAIN_CONDITIONAL_AT_RULE_NAMES.has(decodeName(context.name)));
	const segments = [...layerStack, ...layerSegments];
	for (let length = layerStack.length + 1; length <= segments.length; length++) {
		const fullLayerName = getFullLayerName(segments.slice(0, length));
		const layerPosition = docContext.layerOrder.get(fullLayerName);
		if (!layerPosition) {
			docContext.layerOrder.set(fullLayerName, { first: position, firstCertain: certain ? position : UNDECLARED_LAYER_POSITION });
		} else if (certain && layerPosition.firstCertain === UNDECLARED_LAYER_POSITION) {
			layerPosition.firstCertain = position;
		}
	}
}

function minifyStylesheetRules(cssRules: cssTree.List<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, docContext: DocContext): void {
	const removedRules = new Set<cssTree.ListItem<cssTree.CssNode>>();
	let nestedRuleSeen = false;
	let declarationsOrder;
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		docContext.stats.processed++;
		if (cssRule.data.type === DECLARATION_TYPE) {
			if (nestedRuleSeen) {
				if (declarationsOrder === undefined) {
					declarationsOrder = docContext.rulesCounter++;
				}
				cssRule.data.order = declarationsOrder;
			}
		} else {
			minifyRule(cssRule.data, cssRule, stylesheets, processingContext, removedRules, docContext);
			nestedRuleSeen = true;
			declarationsOrder = undefined;
		}
	}
	removeRules(cssRules, removedRules, docContext);
}

function minifyRule(ruleData: CssNodeProbe, cssRule: cssTree.ListItem<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	const atRuleName = decodeName((ruleData as cssTree.Atrule).name);
	if (isImportRule(ruleData)) {
		minifyImportRule(ruleData as cssTree.Atrule, cssRule, stylesheets, processingContext, removedRules, docContext);
	} else if (ruleData.type === AT_RULE_TYPE && atRuleName === LAYER_NAME && hasChildNodes(ruleData.block)) {
		minifyLayerRule(ruleData, cssRule, stylesheets, processingContext, removedRules, docContext);
	} else if (ruleData.type === AT_RULE_TYPE && atRuleName === SCOPE_NAME && hasChildNodes(ruleData.block)) {
		minifyScopeRule(ruleData, cssRule, stylesheets, processingContext, removedRules, docContext);
	} else if (ruleData.type === AT_RULE_TYPE && atRuleName !== FONT_FACE_NAME && atRuleName !== KEYFRAMES_NAME && !atRuleName.startsWith(VENDOR_PREFIX) && hasChildNodes(ruleData.block)) {
		minifyAtRule(ruleData, cssRule, stylesheets, processingContext, removedRules, docContext);
	} else if (ruleData.type === RULE_TYPE && hasChildNodes(ruleData.prelude)) {
		minifyStylesheetRule(ruleData, cssRule, stylesheets, processingContext, removedRules, docContext);
	}
}

function minifyImportRule(ruleData: cssTree.Atrule, _cssRule: cssTree.ListItem<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, _removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	const urlNode = ruleData.prelude.children.head.data as cssTree.Url | cssTree.StringNode;
	const conditionalStack = buildImportConditionalStack(processingContext.conditionalStack, urlNode);
	const layerSegments = getImportLayerSegments(ruleData, urlNode, docContext);
	const layerStack = layerSegments ? [...processingContext.layerStack, ...layerSegments] : processingContext.layerStack;
	const importedNamespaces = namespaceContext(urlNode.importedChildren);
	minifyStylesheetRules(urlNode.importedChildren, stylesheets, {
		...processingContext,
		layerStack,
		conditionalStack,
		namespacePrefixes: importedNamespaces.namespacePrefixes,
		// the importer's default namespace reaches the imported rules once they are inlined
		hasDefaultNamespace: processingContext.hasDefaultNamespace || importedNamespaces.hasDefaultNamespace
	}, docContext);
}

function minifyLayerRule(ruleData: cssTree.Atrule, cssRule: cssTree.ListItem<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	const layerSegments = getLayerSegments(ruleData, docContext);
	const layerStack = [...processingContext.layerStack, ...layerSegments];
	if (!docContext.layerOrder.has(getFullLayerName(layerStack))) {
		registerLayerDeclaration(processingContext.layerStack, layerSegments, processingContext.conditionalStack, docContext);
	}
	const newProcessingContext = { ...processingContext, layerStack };
	expandRawCssRules(ruleData);
	minifyStylesheetRules(ruleData.block.children, stylesheets, newProcessingContext, docContext);
	if (!hasChildNodes(ruleData.block) && !isNamedLayerRule(ruleData)) {
		docContext.stats.discarded++;
		removedRules.add(cssRule);
	}
}

// Whether an at-rule emptied of its rules still does something: a named @layer block, `@layer a {}`,
// places a in the layer order where it stands, and stays a block since the statement `@layer a;` is
// invalid nested in a style rule. An anonymous layer cannot be named again, so its emptied block goes.
function isNamedLayerRule(ruleData: cssTree.Atrule): boolean {
	return decodeName(ruleData.name) === LAYER_NAME && hasChildNodes(ruleData.prelude);
}

function getScopePrelude(ruleData: cssTree.Atrule): cssTree.CssNode | null {
	const { prelude } = ruleData;
	if (prelude && prelude.type === RAW_TYPE) {
		return cssTree.parse(cssTree.generate(prelude), SCOPE_PRELUDE_OPTIONS);
	}
	return prelude;
}

function minifyScopeRule(ruleData: cssTree.Atrule, cssRule: cssTree.ListItem<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	let scopeContext;
	try {
		const parsedPrelude = parsePrelude(getScopePrelude(ruleData));
		scopeContext = buildScopeContext(parsedPrelude, processingContext, docContext);
	} catch (error) {
		if (DEBUG) {
			// eslint-disable-next-line no-console
			console.error(PARSE_CSS_ERROR_MESSAGE, { ruleData, error });
		}
	}
	if (!scopeContext) {
		// an invalid prelude drops the whole @scope, as in the browser
		docContext.stats.discarded++;
		removedRules.add(cssRule);
		return;
	}
	const newProcessingContext = {
		...processingContext,
		// & in the body stands for the scope root, not for a rule around the @scope
		ancestorsSelectors: [],
		scopeStack: [...(processingContext.scopeStack || []), scopeContext],
		hasUnqueryableSelector: processingContext.hasUnqueryableSelector || scopeContext.hasUnqueryableSelector,
		hasNestedUnqueryablePseudoClass: processingContext.hasNestedUnqueryablePseudoClass || scopeContext.hasNestedUnqueryablePseudoClass
	};
	expandRawCssRules(ruleData);
	minifyStylesheetRules(ruleData.block.children, stylesheets, newProcessingContext, docContext);
	if (!hasChildNodes(ruleData.block)) {
		docContext.stats.discarded++;
		removedRules.add(cssRule);
	}
}

// A @scope nested in a style rule has its roots among the elements its prelude matches relative to
// the rule's, as a nested rule would. Chrome 155 has two quirks there, which are not modelled:
// without a prelude, it scopes the rules to the stylesheet's parent element, and inside another
// @scope, it reads the prelude relative to that scope's root, both whatever the rule matches. Such a
// @scope is kept with all its rules, which are not ranked.
function buildScopeContext(parsedPrelude: ScopePrelude, processingContext: ProcessingContext, docContext: DocContext): ScopeContext {
	const scopeStack = processingContext.scopeStack || [];
	const includeSelectors = parsedPrelude && parsedPrelude.include ? parsedPrelude.include : [];
	const excludeSelectors = parsedPrelude && parsedPrelude.exclude ? parsedPrelude.exclude : [];
	const includeAnalysis = analyzeScopeSelectors(includeSelectors, processingContext.hasDefaultNamespace);
	const excludeAnalysis = analyzeScopeSelectors(excludeSelectors, processingContext.hasDefaultNamespace);
	const unmodelled = processingContext.ancestorsSelectors.length > 0 && (!includeSelectors.length || scopeStack.length > 0);
	let rootElements = [];
	if (!includeSelectors.length) {
		rootElements = getImplicitScopeRoots(processingContext.ownerElement, docContext);
	} else if (!unmodelled) {
		rootElements = collectScopeRootElements(includeSelectors, processingContext, docContext);
	}
	if (!rootElements.length && (unmodelled || includeAnalysis.hasNestedUnqueryablePseudoClass || processingContext.hasNestedUnqueryablePseudoClass)) {
		rootElements = scopeStack.length ? Array.from(scopeStack[scopeStack.length - 1].rootElements) : getDefaultScopeRoots(docContext);
	}
	// a @scope whose prelude matches no root is walked all the same: its rules match nothing, and a
	// named @layer block in it still places its layer in the order
	const uniqueRoots = Array.from(new Set(rootElements.filter(Boolean)));
	const boundaryElements = collectScopeBoundaryElements(excludeSelectors, uniqueRoots, docContext, processingContext.hasDefaultNamespace);
	return {
		id: docContext.scopeIdCounter++,
		rootElements: new Set(uniqueRoots),
		stopElements: boundaryElements,
		hasUnqueryableSelector: unmodelled || includeAnalysis.hasUnqueryableSelector || excludeAnalysis.hasUnqueryableSelector,
		hasNestedUnqueryablePseudoClass: unmodelled || includeAnalysis.hasNestedUnqueryablePseudoClass
	};
}

function analyzeScopeSelectors(selectors: ScopePreludeSelector[], defaultNamespace: boolean): { hasUnqueryableSelector: boolean, hasNestedUnqueryablePseudoClass: boolean } {
	const analysis = { hasUnqueryableSelector: false, hasNestedUnqueryablePseudoClass: false };
	selectors.forEach(selectorInfo => {
		const { hasUnqueryableSelector, hasNestedUnqueryablePseudoClass } = analyzeSelector(selectorInfo.data, defaultNamespace);
		analysis.hasUnqueryableSelector ||= hasUnqueryableSelector;
		analysis.hasNestedUnqueryablePseudoClass ||= hasNestedUnqueryablePseudoClass;
	});
	return analysis;
}

function collectScopeRootElements(includeSelectors: ScopePreludeSelector[], processingContext: ProcessingContext, docContext: DocContext): Element[] {
	const { ancestorsSelectors, scopeStack } = processingContext;
	const roots: Set<Element> = new Set();
	includeSelectors.forEach(selectorInfo => {
		const nestedSelector = getNestedSelector(selectorInfo, ancestorsSelectors, Boolean(scopeStack.length), docContext);
		const selectorText = getMatchedSelectorText(selectorInfo, nestedSelector, scopeStack, false, docContext);
		const matchedNodes = scopeStack.length ? matchElementsInScope(selectorText, scopeStack) : querySelectorAll(docContext.doc, selectorText);
		filterElementsByScopes(matchedNodes, scopeStack).forEach(match => roots.add(match));
	});
	return Array.from(roots);
}

function collectScopeBoundaryElements(excludeSelectors: ScopePreludeSelector[], rootElements: Element[], docContext: DocContext, defaultNamespace: boolean): Map<Element, Set<Element>> {
	const boundaries = new Map();
	if (!excludeSelectors.length || !rootElements.length) {
		return boundaries;
	}
	excludeSelectors.forEach(selectorInfo => {
		const { hasUnqueryableSelector, hasNestedUnqueryablePseudoClass } = analyzeSelector(selectorInfo.data, defaultNamespace);
		if (!hasUnqueryableSelector && !hasNestedUnqueryablePseudoClass) {
			const selectorText = getScopedSelectorText(sanitizeSelector(selectorInfo, docContext), docContext);
			rootElements.forEach(root => {
				const rootBoundaries = boundaries.get(root) || new Set();
				matchSelectorWithinRoot(root, selectorText).forEach(node => rootBoundaries.add(node));
				if (rootBoundaries.size) {
					boundaries.set(root, rootBoundaries);
				}
			});
		}
	});
	return boundaries;
}

// The namespace state of a sheet's own rules: its declared prefixes, and whether one is the default.
function namespaceContext(cssRules: cssTree.List<cssTree.CssNode>): { hasDefaultNamespace: boolean, namespacePrefixes: Set<string> } {
	const namespacePrefixes = getNamespacePrefixes(cssRules);
	return { hasDefaultNamespace: namespacePrefixes.has(""), namespacePrefixes };
}

// Returns the prefixes the @namespace rules of a stylesheet declare, the default namespace as "".
function getNamespacePrefixes(cssRules: cssTree.List<cssTree.CssNode>): Set<string> {
	const prefixes = new Set<string>();
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		const ruleData = cssRule.data;
		if (ruleData.type === AT_RULE_TYPE && ruleData.name && decodeName(ruleData.name) === NAMESPACE_AT_RULE_NAME && ruleData.prelude && ruleData.prelude.children) {
			// a prefix declared without a namespace, `@namespace x;`, is dropped by the browser
			const [first, second] = ruleData.prelude.children.toArray().filter(node => node.type !== WHITESPACE_TYPE);
			if (first && (first.type === URL_TYPE || first.type === STRING_TYPE)) {
				prefixes.add("");
			} else if (first && first.type === IDENTIFIER_TYPE && second && (second.type === URL_TYPE || second.type === STRING_TYPE)) {
				prefixes.add(first.name);
			}
		}
	}
	return prefixes;
}

function getStylesheetOwnerElement(key: StylesheetKey): Element {
	if (key && key.element) {
		return key.element;
	}
	return key && key.nodeType === 1 ? key as Element : null;
}

function getImplicitScopeRoots(ownerElement: Element, docContext: DocContext): Element[] {
	if (ownerElement && ownerElement.parentElement) {
		return [ownerElement.parentElement];
	}
	return getDefaultScopeRoots(docContext);
}

function getDefaultScopeRoots(docContext: DocContext): Element[] {
	const roots = [];
	if (docContext.doc && docContext.doc.documentElement) {
		roots.push(docContext.doc.documentElement);
	}
	if (!roots.length && docContext.doc && docContext.doc.body) {
		roots.push(docContext.doc.body);
	}
	if (!roots.length && docContext.doc && docContext.doc.children) {
		roots.push(...Array.from<Element>(docContext.doc.children).filter(node => node.nodeType === 1));
	}
	return roots;
}

function minifyAtRule(ruleData: cssTree.Atrule, cssRule: cssTree.ListItem<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	const newConditionalStack = buildConditionalStack(processingContext.conditionalStack, ruleData, docContext);
	const newProcessingContext = { ...processingContext, conditionalStack: newConditionalStack };
	expandRawCssRules(ruleData);
	minifyStylesheetRules(ruleData.block.children, stylesheets, newProcessingContext, docContext);
	if (!hasChildNodes(ruleData.block)) {
		docContext.stats.discarded++;
		removedRules.add(cssRule);
	}
}

function minifyStylesheetRule(ruleData: cssTree.Rule, cssRule: cssTree.ListItem<cssTree.CssNode>, stylesheets: Stylesheets, processingContext: ProcessingContext, removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	ruleData.order = docContext.rulesCounter++;
	if (!isPreludeSupported(ruleData.prelude, processingContext.namespacePrefixes, docContext)) {
		return;
	}
	expandRawCssRules(ruleData);
	const unmatchedSelectors = processSelectors(ruleData, processingContext, docContext);
	const appliesToNothing = unmatchedSelectors.length === ruleData.prelude.children.size;
	const scoped = Boolean(processingContext.scopeStack && processingContext.scopeStack.length);
	const wasDiscarded = removeUnmatchedSelectors(ruleData, getRemovableSelectors(ruleData, unmatchedSelectors, scoped, docContext), removedRules, cssRule, docContext);
	if (!wasDiscarded && hasChildNodes(ruleData.block)) {
		if (appliesToNothing) {
			// the rule stays for the rules nested in it
			removeDeclarations(ruleData.block.children);
		}
		processNestedRules(ruleData, stylesheets, processingContext, docContext);
	}
}

// Matches the selectors of a rule and registers what they match; returns the selectors that match
// nothing, which the rule may still need (see getRemovableSelectors).
function processSelectors(ruleData: cssTree.Rule, processingContext: ProcessingContext, docContext: DocContext): SelectorItem[] {
	const unmatchedSelectors = [];
	const { ancestorsSelectors, scopeStack } = processingContext;
	for (let selector = ruleData.prelude.children.head, selectorIndex = 0; selector; selector = selector.next, selectorIndex++) {
		const analysis = analyzeSelector(selector.data, processingContext.hasDefaultNamespace);
		const { startsWithCombinator } = analysis;
		const hasUnqueryableSelector = analysis.hasUnqueryableSelector || Boolean(processingContext.hasUnqueryableSelector);
		const hasNestedUnqueryablePseudoClass = analysis.hasNestedUnqueryablePseudoClass || Boolean(processingContext.hasNestedUnqueryablePseudoClass);
		if (hasUnqueryableSelector) {
			ruleData.hasUnqueryableSelector = true;
		}
		if (hasNestedUnqueryablePseudoClass) {
			ruleData.hasNestedUnqueryablePseudoClass = true;
		}
		const nestedSelector = getNestedSelector(selector, ancestorsSelectors, Boolean(scopeStack && scopeStack.length), docContext);
		registerSelector(selector, nestedSelector, ruleData, processingContext, docContext);
		const relativeToScope = startsWithCombinator && !(ancestorsSelectors && ancestorsSelectors.length) && Boolean(scopeStack && scopeStack.length);
		const selectorText = getMatchedSelectorText(selector, nestedSelector, scopeStack, relativeToScope, docContext);
		const matchedElements = matchElements(selector, selectorText, scopeStack, docContext);
		if (hasNestedUnqueryablePseudoClass) {
			registerIndeterminateRevertLayer(ruleData, docContext);
		}
		if (matchedElements.length) {
			if (hasUnqueryableSelector) {
				registerRevertLayerElements(ruleData, matchedElements, docContext);
			} else {
				updateMatchingSelectors(matchedElements, selector, docContext);
			}
		} else if (!hasNestedUnqueryablePseudoClass) {
			unmatchedSelectors.push(selector);
		}
	}
	return unmatchedSelectors;
}

// The unmatched selectors a rule can lose, all of them unless rules are nested in it, where & stands
// for the whole list. Inside @scope it loses none: & may stand for an element out of scope, a limit
// element or one outside the root, since only the subject of a nested rule has to be in scope, so
// `:scope .c { & + .a {} }` applies to the sibling of a limit element. Losing them all, it keeps them
// when it holds a @scope or a named @layer block, which act whatever the rule matches; the declarations
// of a rule kept for its nested rules go (see minifyStylesheetRule). Otherwise it keeps the unmatched
// selectors more specific than any matched one, since & weighs the most specific selector of the list.
function getRemovableSelectors(ruleData: cssTree.Rule, unmatchedSelectors: SelectorItem[], scoped: boolean, docContext: DocContext): SelectorItem[] {
	if (!unmatchedSelectors.length || !hasNestedRules(ruleData)) {
		return unmatchedSelectors;
	}
	if (scoped) {
		return [];
	}
	if (unmatchedSelectors.length === ruleData.prelude.children.size) {
		return holdsScopeOrNamedLayer(ruleData) ? [] : unmatchedSelectors;
	}
	const unmatchedSet = new Set(unmatchedSelectors);
	let keptSpecificity = { a: 0, b: 0, c: 0 };
	for (let selector = ruleData.prelude.children.head; selector; selector = selector.next) {
		if (!unmatchedSet.has(selector) && !hasPseudoElement(selector.data)) {
			const { specificity } = docContext.selectorData.get(selector);
			if (compareSpecificities(specificity, keptSpecificity) > 0) {
				keptSpecificity = specificity;
			}
		}
	}
	return unmatchedSelectors.filter(selector => compareSpecificities(docContext.selectorData.get(selector).specificity, keptSpecificity) <= 0);
}

// Whether a @scope or a named @layer block is nested in the rule at any depth, including in the raw
// text of the rules css-tree leaves unparsed until the pass reaches them: Chrome may apply the rules
// of the @scope whatever the rule matches (see buildScopeContext), and the block places its layer.
function holdsScopeOrNamedLayer(ruleData: cssTree.Rule): boolean {
	return Boolean(cssTree.find(ruleData.block, node =>
		(node.type === AT_RULE_TYPE && Boolean(node.block) && (decodeName(node.name) === SCOPE_NAME || isNamedLayerRule(node as cssTree.Atrule))) ||
		(node.type === RAW_TYPE && holdsBlock(node.value) && SCOPE_OR_NAMED_LAYER_TEST.test(node.value))));
}

function hasNestedRules(ruleData: cssTree.Rule): boolean {
	if (hasChildNodes(ruleData.block)) {
		for (let child = ruleData.block.children.head; child; child = child.next) {
			if (child.data.type !== DECLARATION_TYPE) {
				return true;
			}
		}
	}
	return false;
}

function compareSpecificities(specificityA: Specificity, specificityB: Specificity): number {
	return (specificityA.a - specificityB.a) || (specificityA.b - specificityB.b) || (specificityA.c - specificityB.c);
}

function analyzeSelector(selector: CssNodeProbe, defaultNamespace: boolean): { hasUnqueryableSelector: boolean, hasNestedUnqueryablePseudoClass: boolean, startsWithCombinator: boolean } {
	let hasUnqueryableSelector = Boolean(defaultNamespace);
	let hasNestedUnqueryablePseudoClass = false;
	let functionalPseudoClassDepth = 0;
	cssTree.walk(selector, {
		enter(node) {
			if (node.type === SELECTOR_TYPE && functionalPseudoClassDepth && defaultNamespace) {
				// the default namespace reaches the selector arguments too, and ignoring it in :not() narrows the match
				hasNestedUnqueryablePseudoClass = true;
			} else if (node.type === PSEUDO_ELEMENT_SELECTOR_TYPE) {
				hasUnqueryableSelector = true;
				if (functionalPseudoClassDepth) {
					hasNestedUnqueryablePseudoClass = true;
				}
			} else if (node.type === PSEUDO_CLASS_SELECTOR_TYPE) {
				if (PSEUDO_ELEMENT_SYNONYMS.has(decodeName(node.name)) || matchUnqueryablePseudoClass(node)) {
					hasUnqueryableSelector = true;
					if (functionalPseudoClassDepth) {
						hasNestedUnqueryablePseudoClass = true;
					}
				}
				if (FUNCTIONAL_PSEUDO_CLASS_NAMES.has(node.name.toLowerCase())) {
					functionalPseudoClassDepth++;
				}
			} else if (node.type === ATTRIBUTE_SELECTOR_TYPE && matchUnqueryableAttributeSelector(node)) {
				hasUnqueryableSelector = true;
				if (functionalPseudoClassDepth) {
					hasNestedUnqueryablePseudoClass = true;
				}
			} else if (node.type === TYPE_SELECTOR_TYPE && typeof node.name === "string" && node.name.includes(NAMESPACE_SEPARATOR)) {
				hasUnqueryableSelector = true;
				if (functionalPseudoClassDepth) {
					hasNestedUnqueryablePseudoClass = true;
				}
			}
		},
		leave(node) {
			if (node.type === PSEUDO_CLASS_SELECTOR_TYPE && FUNCTIONAL_PSEUDO_CLASS_NAMES.has(node.name.toLowerCase())) {
				functionalPseudoClassDepth--;
			}
		}
	});
	const firstChild = selector.children.head.data;
	const startsWithCombinator = firstChild && firstChild.type === COMBINATOR_NAME;
	return { hasUnqueryableSelector, hasNestedUnqueryablePseudoClass, startsWithCombinator };
}

function isPreludeSupported(prelude: cssTree.SelectorList | cssTree.Raw, namespacePrefixes: Set<string>, docContext: DocContext): boolean {
	for (let selector = prelude.children.head; selector; selector = selector.next) {
		if (hasUndeclaredNamespacePrefix(selector.data, namespacePrefixes) || !isSelectorSupported(selector.data, docContext)) {
			return false;
		}
	}
	return true;
}

// Tells whether the selector holds a type selector whose namespace prefix the stylesheet does not
// declare, which makes the browser drop the whole rule: removing that selector from the list as
// unmatched would bring the rule into effect.
function hasUndeclaredNamespacePrefix(selector: cssTree.CssNode, namespacePrefixes: Set<string>): boolean {
	return Boolean(cssTree.find(selector, node => {
		if (node.type === TYPE_SELECTOR_TYPE && typeof node.name === "string" && node.name.includes(NAMESPACE_SEPARATOR)) {
			const prefix = node.name.substring(0, node.name.lastIndexOf(NAMESPACE_SEPARATOR));
			return prefix !== "" && prefix !== "*" && !namespacePrefixes.has(prefix);
		}
		return false;
	}));
}

function isSelectorSupported(selector: cssTree.CssNode, docContext: DocContext): boolean {
	if (!globalThis.CSS || !globalThis.CSS.supports) {
		return true;
	}
	const selectorNode = cssTree.clone(selector) as cssTree.Selector;
	cssTree.walk(selectorNode, {
		visit: TYPE_SELECTOR_TYPE,
		enter(node: cssTree.TypeSelector) {
			if (typeof node.name === "string" && node.name.includes(NAMESPACE_SEPARATOR)) {
				node.name = node.name.substring(node.name.lastIndexOf(NAMESPACE_SEPARATOR) + 1);
			}
		}
	});
	let selectorText = cssTree.generate(selectorNode);
	const firstChild = selectorNode.children && selectorNode.children.head && selectorNode.children.head.data;
	if (firstChild && firstChild.type === COMBINATOR_NAME) {
		selectorText = SCOPE_PSEUDO_CLASS + selectorText;
	}
	if (!docContext.supportedSelectors.has(selectorText)) {
		let supported;
		try {
			supported = globalThis.CSS.supports(SELECTOR_SUPPORTS_PREFIX + selectorText + SELECTOR_SUPPORTS_SUFFIX);
		} catch {
			supported = true;
		}
		docContext.supportedSelectors.set(selectorText, supported);
	}
	return docContext.supportedSelectors.get(selectorText);
}

function updateMatchingSelectors(matchedElements: Element[], selector: SelectorItem, docContext: DocContext): void {
	matchedElements.forEach(element => {
		docContext.matchedElements.add(element);
		let matchingSelectors = docContext.matchingSelectors.get(element);
		if (!matchingSelectors) {
			matchingSelectors = [];
			docContext.matchingSelectors.set(element, matchingSelectors);
		}
		matchingSelectors.push(selector);
	});
}

function processNestedRules(ruleData: cssTree.Rule, stylesheets: Stylesheets, processingContext: ProcessingContext, docContext: DocContext): void {
	const newProcessingContext = {
		...processingContext,
		ancestorsSelectors: [...processingContext.ancestorsSelectors, ruleData.prelude],
		hasUnqueryableSelector: Boolean(ruleData.hasUnqueryableSelector),
		hasNestedUnqueryablePseudoClass: Boolean(ruleData.hasNestedUnqueryablePseudoClass)
	};
	minifyStylesheetRules(ruleData.block.children, stylesheets, newProcessingContext, docContext);
}

function registerSelector(selector: SelectorItem, nestedSelector: SelectorRef | null, ruleData: cssTree.Rule, processingContext: ProcessingContext, docContext: DocContext): void {
	const {
		layerStack,
		scopeStack,
		conditionalStack
	} = processingContext;
	docContext.selectorData.set(selector, {
		specificity: computeMaxSpecificity(nestedSelector === null ? selector.data : nestedSelector.data),
		rule: ruleData,
		layerStack,
		scopeStack,
		conditionalStack
	});
}

function computeCascadedStylesForElement(element: Element, winningDeclarations: Set<cssTree.ListItem<cssTree.Declaration>>, docContext: DocContext): void {
	const allDeclarations = collectDeclarationItemsForElement(element, docContext);
	const contextGroups = new Map();
	allDeclarations.forEach(declarationData => {
		const { selector } = declarationData;
		const conditionalStack = getConditionalStackForSelector(selector, docContext);
		const contextKey = createContextKey(conditionalStack);
		if (!contextGroups.has(contextKey)) {
			contextGroups.set(contextKey, []);
		}
		contextGroups.get(contextKey).push(declarationData);
	});
	let hasWinningRevertLayer = false;
	contextGroups.forEach(declarations => {
		declarations.sort((declarationA, declarationB) => compareDeclarations(declarationA, declarationB, docContext));
		const propertyDeclarations = new Map();
		declarations.forEach(declarationData => {
			const { property } = declarationData.declaration.data;
			if (!propertyDeclarations.has(property)) {
				propertyDeclarations.set(property, []);
			}
			propertyDeclarations.get(property).push(declarationData);
		});
		propertyDeclarations.forEach(candidates => {
			if (hasUncertainLayerOrder(candidates, docContext)) {
				candidates.forEach(candidate => winningDeclarations.add(candidate.declaration));
				return;
			}
			for (let indexCandidate = candidates.length - 1; indexCandidate >= 0; indexCandidate--) {
				const { declaration, validity } = candidates[indexCandidate];
				winningDeclarations.add(declaration);
				if (validity === VALIDITY_VALID) {
					hasWinningRevertLayer ||= hasRevertLayerKeyword(declaration, docContext);
					if (isBaselineValue(declaration, docContext)) {
						break;
					}
				}
			}
		});
	});
	if (hasWinningRevertLayer || docContext.revertLayerElements.has(element)) {
		allDeclarations.forEach(({ declaration }) => winningDeclarations.add(declaration));
	}
}

function hasUncertainLayerOrder(candidates: DeclarationItem[], docContext: DocContext): boolean {
	const layerStacks = [new Map(), new Map()];
	candidates.forEach(({ declaration, selector }) => {
		if (selector) {
			const { layerStack } = docContext.selectorData.get(selector);
			layerStacks[declaration.data.important ? CSS_IMPORTANCE_IMPORTANT : CSS_IMPORTANCE_NOT_IMPORTANT].set(getFullLayerName(layerStack), layerStack);
		}
	});
	return layerStacks.some(importanceStacks => {
		const stacks = Array.from(importanceStacks.values());
		for (let indexA = 0; indexA < stacks.length; indexA++) {
			for (let indexB = indexA + 1; indexB < stacks.length; indexB++) {
				if (compareLayers(stacks[indexA], stacks[indexB], docContext) === UNCERTAIN_LAYER_ORDER) {
					return true;
				}
			}
		}
		return false;
	});
}

function registerRevertLayerElements(ruleData: cssTree.Rule, matchedElements: Element[], docContext: DocContext): void {
	if (hasRevertLayerDeclaration(ruleData, docContext)) {
		matchedElements.forEach(element => docContext.revertLayerElements.add(element));
	}
}

function registerIndeterminateRevertLayer(ruleData: cssTree.Rule, docContext: DocContext): void {
	if (hasRevertLayerDeclaration(ruleData, docContext)) {
		docContext.hasIndeterminateRevertLayer = true;
	}
}

function hasRevertLayerDeclaration(ruleData: cssTree.Rule, docContext: DocContext): boolean {
	let found = docContext.revertLayerRules.get(ruleData);
	if (found === undefined) {
		found = findRevertLayerDeclaration(ruleData, docContext);
		docContext.revertLayerRules.set(ruleData, found);
	}
	return found;
}

function findRevertLayerDeclaration(ruleData: cssTree.Rule, docContext: DocContext): boolean {
	if (!hasChildNodes(ruleData.block)) {
		return false;
	}
	for (let child = ruleData.block.children.head; child; child = child.next) {
		if (child.data.type === DECLARATION_TYPE && hasRevertLayerKeyword(child as cssTree.ListItem<cssTree.Declaration>, docContext)) {
			return true;
		}
	}
	return false;
}

function hasRevertLayerKeyword(declaration: cssTree.ListItem<cssTree.Declaration>, docContext: DocContext): boolean {
	let found = docContext.revertLayerDeclarations.get(declaration);
	if (found === undefined) {
		found = findRevertLayerKeyword(declaration);
		docContext.revertLayerDeclarations.set(declaration, found);
	}
	return found;
}

function findRevertLayerKeyword(declaration: cssTree.ListItem<cssTree.Declaration>): boolean {
	const { value } = declaration.data;
	if (!value) {
		return false;
	}
	if (value.type === RAW_TYPE) {
		return REVERT_LAYER_TEST.test(decodeIdentifier(value.value));
	}
	return Boolean(cssTree.find(value, node => node.type === IDENTIFIER_TYPE && REVERT_LAYER_KEYWORDS.includes(decodeIdentifier(node.name).toLowerCase())));
}

function createContextKey(conditionalStack: ConditionalContext[]): string {
	return conditionalStack.map(context => `${context.name}:${context.prelude}`).join(CONTEXT_KEY_SEPARATOR);
}

function collectDeclarationItemsForElement(element: Element, docContext: DocContext): DeclarationItem[] {
	const matchingSelectors = docContext.matchingSelectors.get(element);
	const allDeclarations: DeclarationItem[] = [];
	matchingSelectors.forEach(selector => {
		const selectorData = docContext.selectorData.get(selector);
		const cssRule = selectorData.rule;
		if (hasChildNodes(cssRule.block)) {
			const proximity = getScopeProximity(element, selector, docContext);
			const declarations = cssRule.block.children;
			for (let declaration = declarations.head; declaration; declaration = declaration.next) {
				const { type, value, order } = declaration.data as cssTree.Declaration;
				if (type === DECLARATION_TYPE && value) {
					addDeclaration(declaration as cssTree.ListItem<cssTree.Declaration>, selectorData.specificity, false, selector, order === undefined ? cssRule.order : order, proximity);
				}
			}
		}
	});
	const inlineDeclarations = getInlineStyleDeclarations(element);
	for (const declaration of inlineDeclarations) {
		addDeclaration(declaration.declaration, declaration.specificity, true);
	}
	return allDeclarations;

	function addDeclaration(declaration: cssTree.ListItem<cssTree.Declaration>, specificity: Specificity, isInline: boolean, selector?: SelectorItem, order?: number, proximity?: number): void {
		const { property, value, important } = declaration.data;
		if (value.type === VALUE_TYPE && hasChildNodes(value)) {
			const validity = isValidImportance(important) ? getCachedValueValidity(property, value, docContext) : VALIDITY_INVALID;
			if (validity !== VALIDITY_INVALID) {
				allDeclarations.push({
					declaration: declaration as cssTree.ListItem<ValueDeclaration>,
					selector,
					specificity,
					isInline,
					order,
					proximity,
					validity
				});
			}
		}
	}
}

function isBaselineValue(declaration: cssTree.ListItem<ValueDeclaration>, docContext: DocContext): boolean {
	const { property, value } = declaration.data;
	if (property.startsWith(CUSTOM_PROPERTY_PREFIX)) {
		return true;
	}
	if (!docContext.baselineValues.has(value)) {
		docContext.baselineValues.set(value, getBaselineValue(property, value));
	}
	return docContext.baselineValues.get(value);
}

function getBaselineValue(property: string, value: cssTree.Value): boolean {
	if (cssTree.find(value, node => node.type === FUNCTION_TYPE && decodeName(node.name) === VAR_FUNCTION_NAME)) {
		return true;
	}
	try {
		return Boolean(cssTree.lexer.matchProperty(property, value).matched);
	} catch {
		return false;
	}
}

function getCachedValueValidity(property: string, value: cssTree.Value, docContext: DocContext): string {
	if (property.startsWith(CUSTOM_PROPERTY_PREFIX)) {
		return VALIDITY_VALID;
	}
	if (!docContext.valueValidities.has(value)) {
		docContext.valueValidities.set(value, getValueValidity(property, value));
	}
	return docContext.valueValidities.get(value);
}

// css-tree keeps the word after a bang as a string unless it is plainly "important"; the browser
// drops a declaration whose word does not decode to it, such as `!ie`.
function isValidImportance(important: boolean | string): boolean {
	return typeof important !== "string" || decodeIdentifier(important).toLowerCase() === IMPORTANT_KEYWORD;
}

function getScopeProximity(element: Element, selector: SelectorItem, docContext: DocContext): number {
	const proximities = docContext.scopeProximities.get(docContext.scopeProximityKeys.get(selector));
	const proximity = proximities && proximities.get(element);
	return proximity === undefined ? UNSCOPED_PROXIMITY : proximity;
}

function getConditionalStackForSelector(selector: SelectorItem | undefined, docContext: DocContext): ConditionalContext[] {
	let conditionalStack = [];
	if (selector) {
		const selectorData = docContext.selectorData.get(selector);
		if (selectorData && selectorData.conditionalStack) {
			conditionalStack = selectorData.conditionalStack;
		}
	}
	return conditionalStack;
}

// The text a selector is matched by: the nested form when the rule is nested, anchored at the scope
// root inside @scope, where a selector starting with a combinator is relative to the root.
function getMatchedSelectorText(selector: SelectorRef, nestedSelector: SelectorRef | null, scopeStack: ScopeContext[], relativeToScope: boolean, docContext: DocContext): string {
	const selectorText = sanitizeSelector(nestedSelector === null ? selector : nestedSelector, docContext);
	if (relativeToScope) {
		return SCOPE_PSEUDO_CLASS + selectorText;
	}
	return scopeStack && scopeStack.length ? getScopedSelectorText(selectorText, docContext) : selectorText;
}

function matchElements(selector: SelectorItem, selectorText: string, scopeStack: ScopeContext[], docContext: DocContext): Element[] {
	const cacheKey = createScopeCacheKey(selectorText, scopeStack);
	if (scopeStack && scopeStack.length) {
		docContext.scopeProximityKeys.set(selector, cacheKey);
	}
	const cachedNodes = docContext.matchedSelectors.get(cacheKey);
	if (cachedNodes) {
		return cachedNodes;
	}
	let nodes;
	if (scopeStack && scopeStack.length) {
		const proximities = new Map();
		nodes = matchElementsInScope(selectorText, scopeStack, proximities);
		nodes = filterElementsByScopes(nodes, scopeStack);
		docContext.scopeProximities.set(cacheKey, proximities);
	} else {
		nodes = querySelectorAll(docContext.doc, selectorText);
	}
	docContext.matchedSelectors.set(cacheKey, nodes);
	return nodes;
}

function getScopedSelectorText(selectorText: string, docContext: DocContext): string {
	if (!docContext.scopedSelectorTexts.has(selectorText)) {
		let scopedSelectorText = selectorText;
		try {
			const selectorList = parseCss(selectorText, SELECTOR_LIST_CONTEXT);
			scopedSelectorText = selectorList.children.toArray().map(selector => {
				const hasScopePseudoClass = cssTree.find(selector, node => node.type === PSEUDO_CLASS_SELECTOR_TYPE && decodeName(node.name) === SCOPE_PSEUDO_CLASS_NAME);
				return hasScopePseudoClass ? cssTree.generate(selector) : SCOPE_PSEUDO_CLASS + DESCENDANT_COMBINATOR + cssTree.generate(selector);
			}).join(PRELUDE_SEPARATOR);
		} catch {
			if (DEBUG) {
				// eslint-disable-next-line no-console
				console.warn(PARSE_CSS_ERROR_MESSAGE, selectorText);
			}
		}
		docContext.scopedSelectorTexts.set(selectorText, scopedSelectorText);
	}
	return docContext.scopedSelectorTexts.get(selectorText);
}

function createScopeCacheKey(selectorText: string, scopeStack: ScopeContext[]): string {
	if (!scopeStack || !scopeStack.length) {
		return selectorText;
	}
	const signature = scopeStack.map(scope => scope.id).join(CONTEXT_KEY_SEPARATOR);
	return `${selectorText}${CONTEXT_KEY_SEPARATOR}${signature}`;
}

function matchElementsInScope(selectorText: string, scopeStack: ScopeContext[], proximities?: Map<Element, number>): Element[] {
	const currentScope = scopeStack[scopeStack.length - 1];
	const roots = Array.from(currentScope.rootElements);
	if (!roots.length) {
		return [];
	}
	const matchedNodes: Set<Element> = new Set();
	roots.forEach(root => {
		const stopElements = currentScope.stopElements && currentScope.stopElements.get(root);
		matchSelectorWithinRoot(root, selectorText).forEach(node => {
			const proximity = getRootProximity(node, root, stopElements);
			if (proximity !== UNSCOPED_PROXIMITY) {
				matchedNodes.add(node);
				if (proximities) {
					const knownProximity = proximities.get(node);
					if (knownProximity === undefined || proximity < knownProximity) {
						proximities.set(node, proximity);
					}
				}
			}
		});
	});
	return Array.from(matchedNodes);
}

function matchSelectorWithinRoot(root: Element, selectorText: string): Element[] {
	const matchedNodes: Set<Element> = new Set();
	if (!root || root.nodeType !== 1) {
		return [];
	}
	if (matches(root, selectorText)) {
		matchedNodes.add(root);
	}
	let nodes;
	try {
		nodes = root.querySelectorAll(selectorText);
	} catch {
		if (DEBUG) {
			// eslint-disable-next-line no-console
			console.error(QSA_ERROR_MESSAGE, { root, selectorText });
		}
		nodes = matchByTraversal([root], selectorText, true);
	}
	for (const node of nodes) {
		matchedNodes.add(node);
	}
	return Array.from(matchedNodes);
}

function matches(element: Element, selectorText: string): boolean {
	if (!element || element.nodeType !== 1) {
		return false;
	}
	try {
		return element.matches(selectorText);
	} catch {
		return false;
	}
}

function matchByTraversal(roots: Element[], selectorText: string, skipFirst: boolean): Element[] {
	const results = [];
	const visited = new Set();
	const stack = [];
	roots.forEach(root => {
		if (root && root.nodeType === 1) {
			stack.push({ node: root, include: !skipFirst });
		}
	});
	while (stack.length) {
		const { node, include } = stack.pop();
		if (!node || visited.has(node)) {
			continue;
		}
		visited.add(node);
		if (include && matches(node, selectorText)) {
			results.push(node);
		}
		for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
			stack.push({ node: child, include: true });
		}
	}
	return results;
}

function getTraversalRoots(root: QueryRoot): Element[] {
	if (!root) {
		return [];
	}
	if (root.nodeType === 9 || root.nodeType === 11) {
		if (root.documentElement) {
			return [root.documentElement];
		}
		return root.children ? Array.from<Element>(root.children).filter(node => node.nodeType === 1) : [];
	}
	return [root as Element];
}

function filterElementsByScopes(elements: Element[], scopeStack: ScopeContext[]): Element[] {
	if (!scopeStack || !scopeStack.length) {
		return elements;
	}
	return elements.filter(element => isElementWithinScopes(element, scopeStack));
}

function isElementWithinScopes(element: Element, scopeStack: ScopeContext[]): boolean {
	if (!element) {
		return false;
	}
	for (let index = 0; index < scopeStack.length; index++) {
		if (!isElementWithinScope(element, scopeStack[index])) {
			return false;
		}
	}
	return true;
}

function isElementWithinScope(element: Element, scopeContext: ScopeContext): boolean {
	const { rootElements, stopElements } = scopeContext;
	for (let current = element; current && current.nodeType === 1; current = current.parentElement) {
		if (rootElements.has(current) && getRootProximity(element, current, stopElements && stopElements.get(current)) !== UNSCOPED_PROXIMITY) {
			return true;
		}
	}
	return false;
}

function getRootProximity(element: Element, root: Element, stopElements: Set<Element>): number {
	const ancestors = [];
	for (let current = element; current && current.nodeType === 1; current = current.parentElement) {
		ancestors.push(current);
		if (current === root) {
			return isPathBlocked(ancestors, stopElements) ? UNSCOPED_PROXIMITY : ancestors.length - 1;
		}
	}
	return UNSCOPED_PROXIMITY;
}

function isPathBlocked(ancestors: Element[], stopElements: Set<Element>): boolean {
	return Boolean(stopElements) && ancestors.some(ancestor => stopElements.has(ancestor));
}

// `scoped` says whether the outermost of `ancestorsSelectors` is a rule inside @scope.
function getNestedSelector(selector: SelectorRef, ancestorsSelectors: (cssTree.SelectorList | cssTree.Raw)[], scoped: boolean, docContext: DocContext): SelectorRef | null {
	if (!ancestorsSelectors || !ancestorsSelectors.length) {
		return null;
	}
	const nestedSelectorText = nestSelectorText(getSelectorText(selector.data, docContext), getNestingParentText(ancestorsSelectors, scoped, docContext), docContext);
	return { data: parseCss(nestedSelectorText, SELECTOR_LIST_CONTEXT) };
}

function getNestingParentText(ancestorsSelectors: (cssTree.SelectorList | cssTree.Raw)[], scoped: boolean, docContext: DocContext): string {
	const prelude = ancestorsSelectors[ancestorsSelectors.length - 1];
	if (!docContext.nestingParentTexts.has(prelude)) {
		const grandParentText = ancestorsSelectors.length > 1 ? getNestingParentText(ancestorsSelectors.slice(0, -1), scoped, docContext) : null;
		const selectorTexts = [];
		for (let parentSelector = prelude.children.head; parentSelector; parentSelector = parentSelector.next) {
			if (!hasPseudoElement(parentSelector.data)) {
				const parentText = getSelectorText(parentSelector.data, docContext);
				if (grandParentText !== null) {
					selectorTexts.push(nestSelectorText(parentText, grandParentText, docContext));
				} else {
					selectorTexts.push(scoped ? anchorToScopeRoot(parentSelector.data, parentText) : parentText);
				}
			}
		}
		docContext.nestingParentTexts.set(prelude, selectorTexts.length ? IS_PSEUDO_CLASS_PREFIX + selectorTexts.join(PRELUDE_SEPARATOR) + IS_PSEUDO_CLASS_SUFFIX : NO_ELEMENT_SELECTOR);
	}
	return docContext.nestingParentTexts.get(prelude);
}

// The text of a selector of a rule directly inside @scope, anchored at the scope root as the browser
// reads it: `> .b` as `:where(:scope)> .b`, and `.b` as `:where(:scope) .b` unless it names :scope
// or &, which then stand for the root themselves.
function anchorToScopeRoot(selector: CssNodeProbe, selectorText: string): string {
	if (selector.children.head.data.type === COMBINATOR_NAME) {
		return SCOPE_ROOT_SELECTOR + selectorText;
	}
	const namesRoot = cssTree.find(selector, node => node.type === NESTING_SELECTOR_TYPE || (node.type === PSEUDO_CLASS_SELECTOR_TYPE && decodeName(node.name) === SCOPE_PSEUDO_CLASS_NAME));
	return namesRoot ? selectorText : SCOPE_ROOT_SELECTOR + DESCENDANT_COMBINATOR + selectorText;
}

function hasPseudoElement(selector: cssTree.CssNode): boolean {
	return Boolean(cssTree.find(selector, node => node.type === PSEUDO_ELEMENT_SELECTOR_TYPE || (node.type === PSEUDO_CLASS_SELECTOR_TYPE && PSEUDO_ELEMENT_SYNONYMS.has(decodeName(node.name)))));
}

function nestSelectorText(selectorText: string, parentText: string, docContext: DocContext): string {
	const selector = parseCss(selectorText);
	let hasNestingSelector = false;
	cssTree.walk(selector, {
		visit: NESTING_SELECTOR_TYPE,
		enter(_node, item, list) {
			hasNestingSelector = true;
			list.insertData(getNestingParentNode(parentText, docContext), item);
			list.remove(item);
		}
	});
	if (hasNestingSelector) {
		return cssTree.generate(selector);
	}
	const startsWithCombinator = selector.children.head.data.type === COMBINATOR_NAME;
	return parentText + (startsWithCombinator ? EMPTY_STRING : DESCENDANT_COMBINATOR) + selectorText;
}

function getNestingParentNode(parentText: string, docContext: DocContext): cssTree.CssNode {
	if (!docContext.nestingParentNodes.has(parentText)) {
		docContext.nestingParentNodes.set(parentText, parseCss(parentText).children.head.data);
	}
	return cssTree.clone(docContext.nestingParentNodes.get(parentText));
}

function compareDeclarations(declarationA: DeclarationItem, declarationB: DeclarationItem, docContext: DocContext): number {
	const importantA = declarationA.declaration.data.important ? CSS_IMPORTANCE_IMPORTANT : CSS_IMPORTANCE_NOT_IMPORTANT;
	const importantB = declarationB.declaration.data.important ? CSS_IMPORTANCE_IMPORTANT : CSS_IMPORTANCE_NOT_IMPORTANT;
	if (importantA !== importantB) {
		return importantA - importantB;
	}
	if (declarationA.isInline && !declarationB.isInline) return 1;
	if (!declarationA.isInline && declarationB.isInline) return -1;
	const selectorDataA = declarationA.selector ? docContext.selectorData.get(declarationA.selector) : null;
	const selectorDataB = declarationB.selector ? docContext.selectorData.get(declarationB.selector) : null;
	if (selectorDataA && selectorDataB) {
		const layerComparison = compareLayers(selectorDataA.layerStack, selectorDataB.layerStack, docContext);
		if (layerComparison) {
			return importantA ? -layerComparison : layerComparison;
		}
		const specificityA = declarationA.specificity;
		const specificityB = declarationB.specificity;
		if (specificityA.a !== specificityB.a) {
			return specificityA.a - specificityB.a;
		}
		if (specificityA.b !== specificityB.b) {
			return specificityA.b - specificityB.b;
		}
		if (specificityA.c !== specificityB.c) {
			return specificityA.c - specificityB.c;
		}
		if (declarationA.proximity !== declarationB.proximity) {
			return declarationB.proximity - declarationA.proximity;
		}
		if (declarationA.order !== declarationB.order) {
			return declarationA.order - declarationB.order;
		}
		return 0;
	} else {
		const specificityA = declarationA.specificity;
		const specificityB = declarationB.specificity;
		if (specificityA.a !== specificityB.a) {
			return specificityA.a - specificityB.a;
		}
		if (specificityA.b !== specificityB.b) {
			return specificityA.b - specificityB.b;
		}
		if (specificityA.c !== specificityB.c) {
			return specificityA.c - specificityB.c;
		}
		return 0;
	}
}

function compareLayers(layersA: string[], layersB: string[], docContext: DocContext): number | null {
	const isUnlayeredA = layersA.length === 0;
	const isUnlayeredB = layersB.length === 0;
	if (isUnlayeredA && isUnlayeredB) {
		return 0;
	}
	if (isUnlayeredA) {
		return 1;
	}
	if (isUnlayeredB) {
		return -1;
	}
	const fullLayerNameA = getFullLayerName(layersA);
	const fullLayerNameB = getFullLayerName(layersB);
	if (fullLayerNameA === fullLayerNameB) {
		return 0;
	}
	const comparisonKey = fullLayerNameA + CONTEXT_KEY_SEPARATOR + fullLayerNameB;
	if (!docContext.layerComparisons.has(comparisonKey)) {
		docContext.layerComparisons.set(comparisonKey, compareLayerNames(layersA, layersB, docContext));
	}
	return docContext.layerComparisons.get(comparisonKey);
}

function compareLayerNames(layersA: string[], layersB: string[], docContext: DocContext): number | null {
	const minLength = Math.min(layersA.length, layersB.length);
	for (let indexLayer = 0; indexLayer < minLength; indexLayer++) {
		if (layersA[indexLayer] !== layersB[indexLayer]) {
			const positionA = docContext.layerOrder.get(getFullLayerName(layersA.slice(0, indexLayer + 1)));
			const positionB = docContext.layerOrder.get(getFullLayerName(layersB.slice(0, indexLayer + 1)));
			if (!positionA || !positionB) {
				return UNCERTAIN_LAYER_ORDER;
			}
			if (positionA.firstCertain < positionB.first) {
				return -1;
			}
			if (positionB.firstCertain < positionA.first) {
				return 1;
			}
			return UNCERTAIN_LAYER_ORDER;
		}
	}
	return layersB.length - layersA.length;
}

// The custom properties of the stylesheets: the names read anywhere, the values declared for each
// name, and the declarations that can go when nothing reads their name.
interface CustomPropertyUsage {
	references: Set<string>;
	customValues: Map<string, string[]>;
	removableDeclarations: { name: string; item: cssTree.ListItem<cssTree.CssNode>; list: cssTree.List<cssTree.CssNode> }[];
}

// a custom property nothing reads is dead weight, and a url() in one is a fetch for nothing: linkedin.com
// declares some 680 icons that way under :root, and the rules reading them were removed as unused above.
// A name counts as read wherever it appears outside the property position: in the value of another
// property, in a style attribute, in an at-rule prelude (@container style(), @property), in a stylesheet
// of a shadow root, and transitively in the value of a custom property that is itself read
function removeUnusedCustomProperties(stylesheets: Stylesheets, styles: Map<Element, cssTree.DeclarationList> | undefined, docContext: DocContext): void {
	const usage: CustomPropertyUsage = { references: new Set(), customValues: new Map(), removableDeclarations: [] };
	stylesheets.forEach((stylesheetInfo, key) => {
		if (stylesheetInfo.stylesheet && hasChildNodes(stylesheetInfo.stylesheet)) {
			collectCustomPropertyUsage(stylesheetInfo.stylesheet.children, !stylesheetInfo.scoped && !key.urlNode, usage);
		}
	});
	if (styles) {
		styles.forEach(declarationList => {
			if (hasChildNodes(declarationList)) {
				collectCustomPropertyUsage(declarationList.children, false, usage);
			}
		});
	}
	// SVG presentation attributes take CSS values, var() included: linkedin.com switches its logos between
	// the light and dark variants with display="var(--svgDisplayLight)" on their groups. Every value is
	// scanned, since a function name is matched case-insensitively and may be escaped, VAR( or v\61 r(
	docContext.doc.querySelectorAll("svg, svg *").forEach(element => {
		for (const attribute of element.attributes) {
			collectCustomPropertyNames(attribute.value, name => usage.references.add(name));
		}
	});
	const pending = [...usage.references];
	while (pending.length) {
		const values = usage.customValues.get(pending.pop());
		if (values) {
			values.forEach(value => collectCustomPropertyNames(value, name => {
				if (!usage.references.has(name)) {
					usage.references.add(name);
					pending.push(name);
				}
			}));
		}
	}
	usage.removableDeclarations.forEach(({ name, item, list }) => {
		if (!usage.references.has(name)) {
			list.remove(item);
			docContext.stats.discardedCustomProperties++;
		}
	});
}

function collectCustomPropertyUsage(nodes: cssTree.List<cssTree.CssNode>, removable: boolean, usage: CustomPropertyUsage): void {
	for (let item = nodes.head; item; item = item.next) {
		const data = item.data;
		if (data.type === DECLARATION_TYPE) {
			const valueText = data.value.type === RAW_TYPE ? data.value.value : cssTree.generate(data.value);
			if (data.property.startsWith(CUSTOM_PROPERTY_PREFIX)) {
				const name = decodeIdentifier(data.property);
				let values = usage.customValues.get(name);
				if (!values) {
					values = [];
					usage.customValues.set(name, values);
				}
				values.push(valueText);
				if (removable) {
					usage.removableDeclarations.push({ name, item, list: nodes });
				}
			} else {
				collectCustomPropertyNames(valueText, name => usage.references.add(name));
			}
		} else if (isImportRule(data)) {
			collectCustomPropertyUsage(((data as cssTree.Atrule).prelude.children.head.data as cssTree.Url).importedChildren, removable, usage);
		} else if (data.type === RULE_TYPE) {
			if (hasChildNodes(data.block)) {
				collectCustomPropertyUsage(data.block.children, removable, usage);
			}
		} else if (data.type === AT_RULE_TYPE) {
			if (data.prelude) {
				collectCustomPropertyNames(cssTree.generate(data.prelude), name => usage.references.add(name));
			}
			if (hasChildNodes(data.block)) {
				collectCustomPropertyUsage(data.block.children, removable && decodeName(data.name) !== KEYFRAMES_NAME, usage);
			}
		}
	}
}

function collectCustomPropertyNames(text: string, callback: (name: string) => void): void {
	if (text.includes(CUSTOM_PROPERTY_PREFIX)) {
		for (const match of text.matchAll(CUSTOM_PROPERTY_NAME_TEST)) {
			callback(decodeIdentifier(match[0]));
		}
	}
}

function removeStylesheetEmptyRules(cssRules: cssTree.List<cssTree.CssNode>, docContext: DocContext): void {
	const removedRules = new Set<cssTree.ListItem<cssTree.CssNode>>();
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		const ruleData = cssRule.data;
		if (ruleData.type === RULE_TYPE) {
			if (hasChildNodes(ruleData.block)) {
				removeStylesheetEmptyRules(ruleData.block.children, docContext);
			}
			if (!hasChildNodes(ruleData.block)) {
				docContext.stats.discarded++;
				removedRules.add(cssRule);
			}
		} else if (isImportRule(ruleData)) {
			removeStylesheetEmptyRules(((ruleData as cssTree.Atrule).prelude.children.head.data as cssTree.Url).importedChildren, docContext);
		} else if (ruleData.type === AT_RULE_TYPE && ruleData.block && decodeName(ruleData.name) !== FONT_FACE_NAME && decodeName(ruleData.name) !== KEYFRAMES_NAME) {
			removeStylesheetEmptyRules(ruleData.block.children, docContext);
			if (!hasChildNodes(ruleData.block) && !isNamedLayerRule(ruleData)) {
				docContext.stats.discarded++;
				removedRules.add(cssRule);
			}
		}
	}
	removeRules(cssRules, removedRules, docContext);
}

function removeDeclarations(cssRules: cssTree.List<cssTree.CssNode>): void {
	for (let cssRule = cssRules.head, next; cssRule; cssRule = next) {
		next = cssRule.next;
		if (cssRule.data.type === DECLARATION_TYPE) {
			cssRules.remove(cssRule);
		}
	}
}

// Removes the rules of a block, except that a rule between two declarations becomes an empty rule when
// the browser accepted it: it keeps them in the two rules the browser made of them, which revert-rule
// tells apart; a rule the browser dropped split nothing. removedRules are in the order of the block, so
// the neighbours of each are those left by the removal of the rules before it.
function removeRules(cssRules: cssTree.List<cssTree.CssNode>, removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, docContext: DocContext): void {
	removedRules.forEach(cssRule => {
		const { prev, next } = cssRule;
		if (prev && prev.data.type === DECLARATION_TYPE && next && next.data.type === DECLARATION_TYPE && isAcceptedNestedRule(cssRule.data, docContext)) {
			cssRule.data = parseCss(EMPTY_NESTED_RULE, STYLESHEET_CONTEXT).children.first;
		} else {
			cssRules.remove(cssRule);
		}
	});
}

// Whether the browser keeps a rule nested among declarations as a rule: a style rule whose selectors it
// supports, or one of the group rules allowed there. A rule whose selectors all went unmatched has lost
// them, and was supported to get that far.
function isAcceptedNestedRule(ruleData: cssTree.CssNode, docContext: DocContext): boolean {
	if (ruleData.type === RULE_TYPE) {
		return ruleData.prelude.type !== RAW_TYPE && !ruleData.prelude.children.some(selector => !isSelectorSupported(selector, docContext));
	}
	return ruleData.type === AT_RULE_TYPE && NESTED_GROUP_RULE_NAMES.has(decodeName(ruleData.name));
}

function removeUnmatchedSelectors(ruleData: cssTree.Rule, removedSelectors: SelectorItem[], removedRules: Set<cssTree.ListItem<cssTree.CssNode>>, cssRule: cssTree.ListItem<cssTree.CssNode>, docContext: DocContext): boolean {
	if (removedSelectors && removedSelectors.length) {
		removedSelectors.forEach(selector => ruleData.prelude.children.remove(selector));
	}
	if (!hasChildNodes(ruleData.prelude)) {
		docContext.stats.discarded++;
		removedRules.add(cssRule);
		return true;
	}
	return false;
}

function removeLosingDeclarations(winningDeclarations: Set<cssTree.ListItem<cssTree.Declaration>>, docContext: DocContext): void {
	const allDeclarations = new Map();
	const protectedDeclarations = new Set();
	docContext.matchedElements.forEach(element => {
		const matchingSelectors = docContext.matchingSelectors.get(element);
		if (matchingSelectors) {
			matchingSelectors.forEach(selector => {
				const cssRule = docContext.selectorData.get(selector).rule;
				if (hasChildNodes(cssRule.block)) {
					const declarations = cssRule.block.children;
					for (let declaration = declarations.head; declaration; declaration = declaration.next) {
						if (declaration.data.type === DECLARATION_TYPE) {
							allDeclarations.set(declaration, declarations);
							const { property, value } = declaration.data;
							if (property && property.startsWith(CUSTOM_PROPERTY_PREFIX) || (value && value.type === RAW_TYPE) || cssRule.hasUnqueryableSelector) {
								protectedDeclarations.add(declaration);
							}
						}
					}
				}
			});
		}
	});
	allDeclarations.forEach((list, node) => {
		if (!winningDeclarations.has(node) && !protectedDeclarations.has(node)) {
			list.remove(node);
		}
	});
}

function expandRawCssRules(ruleData: cssTree.Rule | cssTree.Atrule): void {
	const ruleChildren = [];
	if (hasChildNodes(ruleData.block)) {
		for (let cssRuleNode = ruleData.block.children.head; cssRuleNode; cssRuleNode = cssRuleNode.next) {
			const rawRuleText = getRawRuleText(cssRuleNode.data);
			if (rawRuleText !== null) {
				try {
					const stylesheet = parseCss(rawRuleText, STYLESHEET_CONTEXT);
					for (let stylesheetChild = stylesheet.children.head; stylesheetChild; stylesheetChild = stylesheetChild.next) {
						ruleChildren.push(stylesheetChild);
					}
				} catch (error) {
					if (DEBUG) {
						// eslint-disable-next-line no-console
						console.warn(PARSE_CSS_ERROR_MESSAGE, rawRuleText, error);
					}
				}
			} else {
				ruleChildren.push(cssRuleNode);
			}
		}
	}
	ruleData.block.children.clear();
	ruleChildren.forEach(ruleChild => ruleData.block.children.appendData(ruleChild.data));
}

function getRawRuleText(node: cssTree.CssNode): string {
	if (node.type === RAW_TYPE && holdsBlock(node.value)) {
		return node.value;
	}
	if (node.type === DECLARATION_TYPE && !node.property.startsWith(CUSTOM_PROPERTY_PREFIX) && node.value.type === RAW_TYPE && holdsBlock(node.value.value) && node.value.value.trimStart().indexOf(BLOCK_OPEN) > 0) {
		return node.property + DECLARATION_SEPARATOR + node.value.value;
	}
	return null;
}

function holdsBlock(text: string): boolean {
	const blockOpenIndex = text.indexOf(BLOCK_OPEN);
	return blockOpenIndex !== -1 && blockOpenIndex < text.indexOf(BLOCK_CLOSE);
}

function hasChildNodes(node: CssNodeProbe | null): boolean {
	return Boolean(node && node.children && node.children.head);
}

function getSelectorText(selector: cssTree.CssNode, docContext: DocContext): string {
	if (!docContext.selectorTexts.has(selector)) {
		docContext.selectorTexts.set(selector, cssTree.generate(selector));
	}
	return docContext.selectorTexts.get(selector);
}

function getPreludeText(prelude: cssTree.CssNode | null, docContext: DocContext): string {
	if (prelude) {
		if (!docContext.preludeTexts.has(prelude)) {
			docContext.preludeTexts.set(prelude, cssTree.generate(prelude));
		}
		return docContext.preludeTexts.get(prelude);
	} else {
		return EMPTY_STRING;
	}
}

function getFullLayerName(layers: string[]): string {
	return layers.join(LAYER_NAME_KEY_SEPARATOR);
}

function parseCss(text: string, context?: typeof SELECTOR_CONTEXT): cssTree.Selector;
function parseCss(text: string, context: typeof SELECTOR_LIST_CONTEXT): cssTree.SelectorList;
function parseCss(text: string, context: typeof STYLESHEET_CONTEXT): cssTree.StyleSheet;
function parseCss(text: string, context: string = SELECTOR_CONTEXT): cssTree.CssNode {
	const options = { context };
	return cssTree.parse(text, options);
}

function querySelectorAll(root: QueryRoot, selectorText: string): Element[] {
	if (!root) {
		return [];
	}
	const isDocumentNode = root.nodeType === 9 || root.nodeType === 11;
	const hasScopePseudo = Boolean(selectorText && selectorText.indexOf(":scope") !== -1);
	if (isDocumentNode && hasScopePseudo) {
		return matchDocumentScopeSelector(root, selectorText);
	}
	try {
		return Array.from(root.querySelectorAll(selectorText));
	} catch {
		if (DEBUG) {
			// eslint-disable-next-line no-console
			console.warn(QSA_ERROR_MESSAGE, selectorText, root.nodeType === 1 && root.tagName ? root.tagName : EMPTY_STRING);
		}
		const traversalRoots = getTraversalRoots(root);
		return matchByTraversal(traversalRoots, selectorText, false);
	}
}

function matchDocumentScopeSelector(root: QueryRoot, selectorText: string): Element[] {
	const traversalRoots = getTraversalRoots(root);
	if (!traversalRoots.length) {
		return [];
	}
	const matchedNodes: Set<Element> = new Set();
	traversalRoots.forEach(scopeRoot => {
		matchSelectorWithinRoot(scopeRoot, selectorText).forEach(node => matchedNodes.add(node));
	});
	return Array.from(matchedNodes);
}

function getInlineStyleDeclarations(element: Element): { declaration: cssTree.ListItem<cssTree.Declaration>, specificity: Specificity, isInline: boolean }[] {
	const style = element.getAttribute(STYLE_ATTRIBUTE_NAME);
	if (style) {
		let declarationNodes;
		try {
			declarationNodes = cssTree.parse(style, { context: DECLARATION_LIST_CONTEXT });
		} catch {
			return [];
		}
		const declarations = [];
		for (let node = declarationNodes.children && declarationNodes.children.head; node; node = node.next) {
			if (node.data.type === DECLARATION_TYPE) {
				declarations.push({
					declaration: node,
					specificity: { a: 1, b: 0, c: 0 },
					isInline: true
				});
			}
		}
		return declarations;
	} else {
		return [];
	}
}

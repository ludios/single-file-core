// SingleFile node metadata and css-tree declarations missing from the package.
import type { AtrulePrelude, Condition, CssNode, DeclarationList, List, ListItem, MediaQueryList, ParseOptions, Selector, SelectorList, StyleSheet, Value } from "../vendor/css-tree.js";

// Imported rules and conditions attached to an @import URL or string node for the cascade pass.
// anonymousLayerSegments identifies an anonymous layer declared by a bare `layer` keyword.
interface ImportedStylesheetMetadata {
	importedChildren?: List<CssNode>;
	importedMediaText?: string;
	importedLayerName?: string;
	importedSupportsCondition?: string;
	anonymousLayerSegments?: string[] | null;
}

declare module "../vendor/css-tree.js" {
	// Linked-list endpoints documented by css-tree but missing from its declarations.
	interface List<TData> {
		head: ListItem<TData> | null;
		tail: ListItem<TData> | null;
	}

	interface Url extends ImportedStylesheetMetadata {}
	interface StringNode extends ImportedStylesheetMetadata {}

	// Unparsed CSS text has no child nodes.
	interface Raw {
		children?: undefined;
	}

	// Document order and flags for selectors that querySelectorAll cannot fully evaluate.
	interface Rule {
		order?: number;
		hasUnqueryableSelector?: boolean;
		hasNestedUnqueryablePseudoClass?: boolean;
	}
	interface Declaration {
		order?: number;
	}
	// The number of conditions (layer, media, supports) an inlined import wraps around the rules of
	// the sheet it imports.
	interface StyleSheet {
		importWrapperCount?: number;
	}
	// The layer names an `@layer` or `@import ... layer(...)` declares, split on the dots.
	interface Atrule {
		layerSegments?: string[];
	}

	// A media query holds its modifier, its media type and its condition, each null when absent
	// (lib/syntax/node/MediaQuery.js), where the package declares children.
	interface MediaQuery {
		modifier: string | null;
		mediaType: string | null;
		condition: Condition | null;
	}

	// Literal parse contexts select the return type; other contexts keep the package's union.
	interface ParseFunction {
		(source: string, options: ParseOptions & { context: "stylesheet" }): StyleSheet;
		(source: string, options: ParseOptions & { context: "selector" }): Selector;
		(source: string, options: ParseOptions & { context: "selectorList" }): SelectorList;
		(source: string, options: ParseOptions & { context: "declarationList" }): DeclarationList;
		(source: string, options: ParseOptions & { context: "value" }): Value;
		(source: string, options: ParseOptions & { context: "atrulePrelude" }): AtrulePrelude;
		(source: string, options: ParseOptions & { context: "mediaQueryList" }): MediaQueryList;
	}
}

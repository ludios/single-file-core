// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// SingleFile node metadata and css-tree declarations missing from the package.
import type { AtrulePrelude, CssNode, DeclarationList, List, ListItem, ParseOptions, Selector, SelectorList, StyleSheet, Value } from "../vendor/css-tree.js";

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

	// Raw stands for text css-tree did not parse, and the code tells it from a parsed node by probing
	// for children; declared absent, the probe type-checks on unions with Raw in them.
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
	// The layer names an `@layer` or `@import ... layer(...)` declares, split on the dots.
	interface Atrule {
		layerSegments?: string[];
	}

	// Literal parse contexts select the return type; other contexts keep the package's union.
	interface ParseFunction {
		(source: string, options: ParseOptions & { context: "stylesheet" }): StyleSheet;
		(source: string, options: ParseOptions & { context: "selector" }): Selector;
		(source: string, options: ParseOptions & { context: "selectorList" }): SelectorList;
		(source: string, options: ParseOptions & { context: "declarationList" }): DeclarationList;
		(source: string, options: ParseOptions & { context: "value" }): Value;
		(source: string, options: ParseOptions & { context: "atrulePrelude" }): AtrulePrelude;
	}
}

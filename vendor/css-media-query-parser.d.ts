// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Types for the bundled media query parser.

export type MediaQueryContainerType = "media-query" | "media-feature-expression";
export type MediaQueryLeafType = "media-type" | "media-feature" | "keyword" | "colon" | "value" | "url";

// One token of a media query, with the whitespace around it; sourceIndex is its offset in the text.
export interface MediaQueryNode {
	type: MediaQueryLeafType;
	value: string;
	before: string;
	after: string;
	sourceIndex: number;
	parent?: MediaQueryContainer;
	nodes?: undefined;
}

// A media query, or a parenthesized feature expression, holding its tokens in order.
export interface MediaQueryContainer extends Omit<MediaQueryNode, "type" | "nodes"> {
	type: MediaQueryContainerType;
	nodes: MediaQueryAnyNode[];
	// Visits descendants, optionally filtered by type.
	// Stops and returns false if the callback returns false; otherwise returns true.
	walk(callback: MediaQueryCallback): boolean;
	walk(filter: string | RegExp, callback: MediaQueryCallback): boolean;
	// The immediate children only.
	each(callback?: MediaQueryCallback): boolean;
}

export type MediaQueryAnyNode = MediaQueryNode | MediaQueryContainer;

export type MediaQueryCallback = (node: MediaQueryAnyNode, index: number, nodes: MediaQueryAnyNode[]) => boolean | void;

// Parses comma-separated media queries, preserving a leading url(...) as the first node.
export function parseMediaList(source: string): MediaQueryAnyNode[];

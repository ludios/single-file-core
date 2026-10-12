// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Types shared by core modules.
import type * as cssTree from "../vendor/css-tree.js";

// A css-tree node whose block and children can be read without narrowing its type.
export type CssNodeProbe = cssTree.CssNode & { block?: cssTree.Block | null; children?: cssTree.List<cssTree.CssNode> | null };

// A stylesheet's parsed content, media, scope, and `@import` conditions.
export interface StylesheetInfo {
	stylesheet?: cssTree.StyleSheet;
	mediaText?: string;
	scoped?: boolean;
	scope?: Element;
	url?: string;
	layerName?: string;
	supportsCondition?: string;
}

// An `@import` reference used as a stylesheet map key.
export interface ImportKey {
	urlNode: cssTree.Url | cssTree.StringNode;
	importNode: cssTree.Atrule;
	importParent: cssTree.StyleSheet;
	importDeclaresLayer: boolean;
}

// Stylesheet map keys: style/link elements, element wrappers or @import references.
// Absent fields let callers distinguish variants by urlNode, element and nodeType.
export type StylesheetKey =
	| (Element & { element?: undefined; urlNode?: undefined })
	| { element: Element; urlNode?: undefined; nodeType?: undefined }
	| (ImportKey & { element?: undefined; nodeType?: undefined });

export type Stylesheets = Map<StylesheetKey, StylesheetInfo>;

// Font properties read from a computed style.
export type UsedFont = [family: string, weight: string, style: string, variant: string, stretch: string];

// The code points drawn with one family and style, as inclusive ranges; unknown is 1 when some of
// the text could not be read.
export type UsedFontCharactersData = [family: string, style: string, ranges: [number, number][], unknown: 0 | 1];

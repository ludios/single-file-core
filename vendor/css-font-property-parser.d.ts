// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Types for the bundled `font` shorthand parser.
import type { Raw, Value } from "./css-tree.js";

// Parsed `font` shorthand values, with descriptor defaults and unquoted family names.
export interface ParsedFont {
	family: string[];
	style?: string;
	variant?: string;
	weight?: string;
	stretch?: string;
	size?: string;
	lineHeight?: string;
}

// A system font or CSS-wide keyword without an explicit family.
export type ParsedFontKeyword = { system: string; family?: undefined } | { global: string; family?: undefined };

// Throws when the value is not a font shorthand.
export function parse(value: Value | Raw): ParsedFont | ParsedFontKeyword;

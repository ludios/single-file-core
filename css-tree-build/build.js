// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Model-output: Claude Opus 5.5
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const packagePath = require.resolve("css-tree/package.json");
const licensePath = packagePath.replace(/package\.json$/, "LICENSE");
const { name, version } = JSON.parse(readFileSync(packagePath));

const PATCHES = [
	{
		name: "large url() string allocations",
		file: /[/\\]css-tree[/\\].*[/\\]utils[/\\]url\.js$/,
		replacements: [
			[
				"            decoded += str[i];",
				"            // Data URLs can contain megabytes. Append the whole unescaped run:\n            // one concatenation per character otherwise retains a rope node per\n            // byte in the AST, far larger than the resource itself.\n            const nextEscape = str.indexOf('\\\\', i);\n            const runEnd = nextEscape === -1 ? end + 1 : Math.min(nextEscape, end + 1);\n            decoded += str.slice(i, runEnd);\n            i = runEnd - 1;",
				1
			],
			[
				"export function encode(str) {\n    let encoded = '';\n    let wsBeforeHexIsNeeded = false;\n\n    for (let i = 0; i < str.length; i++) {\n        const code = str.charCodeAt(i);\n\n        // If the character is NULL (U+0000), then the REPLACEMENT CHARACTER (U+FFFD).\n        if (code === 0x0000) {\n            encoded += '\\uFFFD';\n            continue;\n        }\n\n        // If the character is in the range [\\1-\\1f] (U+0001 to U+001F) or is U+007F,\n        // the character escaped as code point.\n        // Note: Do not compare with 0x0001 since 0x0000 is precessed before\n        if (code <= 0x001f || code === 0x007F) {\n            encoded += '\\\\' + code.toString(16);\n            wsBeforeHexIsNeeded = true;\n            continue;\n        }\n\n        if (code === SPACE ||\n            code === REVERSE_SOLIDUS ||\n            code === QUOTATION_MARK ||\n            code === APOSTROPHE ||\n            code === LEFTPARENTHESIS ||\n            code === RIGHTPARENTHESIS) {\n            encoded += '\\\\' + str.charAt(i);\n            wsBeforeHexIsNeeded = false;\n        } else {\n            if (wsBeforeHexIsNeeded && isHexDigit(code)) {\n                encoded += ' ';\n            }\n\n            encoded += str.charAt(i);\n            wsBeforeHexIsNeeded = false;\n        }\n    }\n\n    return 'url(' + encoded + ')';\n}\n",
				"export function encode(str) {\n    let wsBeforeHexIsNeeded = false;\n\n    // Keep ordinary runs together instead of allocating a concatenation node\n    // per character. Embedded font/image URLs can be several megabytes long,\n    // including after a prefix that needs escaping, so a whole-string fast\n    // path alone would still leave large allocations for those URLs.\n    const encoded = str.replace(/[^\\x00-\\x20\\x7f\"'()\\\\]+|[\\s\\S]/g, part => {\n        const code = part.charCodeAt(0);\n\n        if (code === 0x0000) {\n            return '\\uFFFD';\n        }\n\n        if (code <= 0x001f || code === 0x007F) {\n            wsBeforeHexIsNeeded = true;\n            return '\\\\' + code.toString(16);\n        }\n\n        if (code === SPACE ||\n            code === REVERSE_SOLIDUS ||\n            code === QUOTATION_MARK ||\n            code === APOSTROPHE ||\n            code === LEFTPARENTHESIS ||\n            code === RIGHTPARENTHESIS) {\n            wsBeforeHexIsNeeded = false;\n            return '\\\\' + part;\n        }\n\n        const prefix = wsBeforeHexIsNeeded && isHexDigit(code) ? ' ' : '';\n        wsBeforeHexIsNeeded = false;\n        return prefix + part;\n    });\n\n    return 'url(' + encoded + ')';\n}\n",
				1
			]
		]
	},
	{
		name: "16MB token offset",
		file: /[/\\]css-tree[/\\].*[/\\]tokenizer[/\\]TokenStream\.js$/,
		replacements: [
			["const OFFSET_MASK = 0x00FFFFFF;", "const OFFSET_MASK = 0x07FFFFFF;", 1],
			["const TYPE_SHIFT = 24;", "const TYPE_SHIFT = 27;", 1],
			[">> TYPE_SHIFT", ">>> TYPE_SHIFT", 9]
		]
	},
	{
		name: "balance buffer cleared beyond the source",
		file: /[/\\]css-tree[/\\].*[/\\]tokenizer[/\\]TokenStream\.js$/,
		replacements: [
			["balance.fill(0);", "balance.fill(0, 0, sourceLength + 1);", 1]
		]
	},
	{
		name: "escaped trailing whitespace in url()",
		file: /[/\\]css-tree[/\\].*[/\\]utils[/\\]url\.js$/,
		replacements: [
			[
				"    while (start < end && isWhiteSpace(str.charCodeAt(end))) {\n        end--;\n    }",
				"    while (start < end && isWhiteSpace(str.charCodeAt(end))) {\n        let backslashes = 0;\n        while (end - backslashes > start && str.charCodeAt(end - backslashes - 1) === REVERSE_SOLIDUS) {\n            backslashes++;\n        }\n        if (backslashes % 2 === 1) {\n            break;\n        }\n        end--;\n    }",
				1
			],
			["decoded = str.substr(i + 1);", "decoded += str.substr(i + 1);", 1]
		]
	},
	{
		name: "nested rule whose selector starts like a declaration",
		file: /[/\\]css-tree[/\\].*[/\\]syntax[/\\]node[/\\]Block\.js$/,
		replacements: [
			["import {\n    WhiteSpace,\n", "import { isCustomProperty } from '../../utils/names.js';\nimport {\n    WhiteSpace,\n", 1],
			[
				`    // If next token is colon, we need to look further ahead to distinguish
    // between property declarations (p: value) and pseudo-class selectors (p:hover)
    if (nextTokenType === Colon) {
        // Look for the token after the colon (skipping whitespace)
        const tokenAfterColon = this.lookupTypeNonSC(2);

        // If it's an identifier (like 'hover', 'first-of-type') or function (like 'nth-child()', 'not()'),
        // this could be a pseudo-class
        if (tokenAfterColon === Ident || tokenAfterColon === Function) {
            // Look further ahead to see if there's a left curly bracket
            // which would indicate this is a selector with a block
            let offset = 3;
            let tokenType;

            // Skip whitespace and look for either a left curly bracket or other tokens
            while (offset <= 15) { // Increased limit to handle function pseudo-classes
                tokenType = this.lookupType(offset);

                if (tokenType === LeftCurlyBracket) {
                    // Found opening brace, this is definitely a selector
                    return true;
                } else if (tokenType === Semicolon || tokenType === RightCurlyBracket) {
                    // Found semicolon or closing brace before opening brace, likely a property
                    return false;
                } else if (tokenType === WhiteSpace || tokenType === Comment) {
                    // Skip whitespace and comments
                    offset++;
                    continue;
                } else {
                    // Other tokens might indicate more complex selectors, continue looking
                    offset++;
                }
            }
        }

        // If we can't determine conclusively, default to property behavior
        return false;
    }
`,
				`    // An ident followed by a colon is ambiguous: 'color: red' is a declaration, 'p:hover {' and
    // 'p::before {' are rules. CSS Syntax (https://drafts.csswg.org/css-syntax/#consume-block-contents)
    // reads a declaration first and falls back to a qualified rule when that fails, which it does
    // when the value holds a top-level {}-block along with other values; a custom property is
    // always a declaration. So the tokens after the colon are scanned at the current nesting level
    // for what comes first: a '{' (a rule) or a ';' / the end of the enclosing block (a declaration)
    if (nextTokenType === Colon) {
        if (isCustomProperty(this.source, this.tokenStart)) {
            return false;
        }

        const startToken = this.tokenIndex;
        let seenValue = false;

        for (let cursor = startToken + this.lookupOffsetNonSC(1) + 1; cursor < this.tokenCount; cursor++) {
            const balanceEnd = this.balance[cursor];

            // the closing token of a block opened before the ident ends the enclosing block
            if (balanceEnd < startToken) {
                break;
            }

            const tokenType = this.getTokenType(cursor);

            switch (tokenType) {
                case WhiteSpace:
                case Comment:
                    break;

                case Semicolon:
                    return false;

                case LeftCurlyBracket:
                    // a block as the whole value, 'prop: { ... }', is a declaration
                    return seenValue;

                default:
                    seenValue = true;

                    // fast forward to the end of a balanced block (function, parentheses or brackets)
                    if (this.isBlockOpenerTokenType(tokenType)) {
                        cursor = balanceEnd;
                    }
            }
        }
    }
`,
				1
			]
		]
	},
	{
		name: "nested rules inside a nested conditional at-rule",
		file: /[/\\]css-tree[/\\].*[/\\]syntax[/\\]atrule[/\\](supports|container|scope|starting-style)\.js$/,
		files: 4,
		replacements: [
			["        block(nested = false) {\n            return this.Block(nested);", "        block(nested = false, { allowNestedRules = false } = {}) {\n            return this.Block(nested, { allowNestedRules });", 1]
		]
	}
];

function applyPatch(patch, source) {
	for (const [pattern, replacement, expectedCount] of patch.replacements) {
		const count = source.split(pattern).length - 1;
		if (count != expectedCount) {
			throw new Error(`css-tree update changed ${patch.file}: found ${count} occurrence(s) of ${JSON.stringify(pattern)}, expected ${expectedCount} — review the ${patch.name} patch`);
		}
		source = source.replaceAll(pattern, replacement);
	}
	return source;
}

const patchPlugin = {
	name: "patch-css-tree",
	setup(build) {
		const applied = new Map(); // patch → number of files it was applied to
		const patchesByFile = new Map();
		for (const patch of PATCHES) {
			patchesByFile.set(patch.file.source, (patchesByFile.get(patch.file.source) || []).concat(patch));
		}
		for (const [source, patches] of patchesByFile) {
			build.onLoad({ filter: new RegExp(source) }, args => {
				let contents = readFileSync(args.path, "utf8");
				for (const patch of patches) {
					applied.set(patch, (applied.get(patch) || 0) + 1);
					contents = applyPatch(patch, contents);
				}
				return { contents, loader: "js" };
			});
		}
		build.onEnd(() => {
			for (const patch of PATCHES) {
				const expected = patch.files || 1;
				if ((applied.get(patch) || 0) != expected) {
					throw new Error(`${patch.file} matched ${applied.get(patch) || 0} file(s), expected ${expected} — the ${patch.name} patch was not applied everywhere`);
				}
			}
		});
	}
};

const banner = [
	`// ${name} ${version} (https://github.com/eslint/csstree), bundled by css-tree-build/build.js`,
	"// with the token offset field widened from 24 to 27 bits so stylesheets larger",
	"// than 16MB do not corrupt the token stream (parsing never terminated on them),",
	"// with the tokenizer clearing only the part of its balance buffer it uses (the",
	"// buffer never shrinks, so every later parse was paying for the largest source),",
	"// with url() decoding keeping an escaped whitespace at the end of the value",
	"// (the decoder trimmed it and lost everything before the escape),",
	"// with a nested rule whose selector starts like a declaration, em :not(.a), a:is(.b) {",
	"// or em::before {, read as a rule (the parser looked 15 tokens ahead for the {, and only",
	"// past an identifier or a function), and with the rules nested in a @supports, @container,",
	"// @scope or @starting-style inside a style rule read as rules (they were read as declarations),",
	"// and with URL encoding/decoding preserving whole runs to avoid per-character ropes",
	"",
	"/*",
	readFileSync(licensePath, "utf8").trim().split("\n").map(line => (" * " + line).trimEnd()).join("\n"),
	" */"
].join("\n");

await build({
	stdin: {
		contents: "export * from \"css-tree\";",
		resolveDir: import.meta.dirname
	},
	bundle: true,
	minify: true,
	format: "esm",
	platform: "browser",
	legalComments: "none",
	banner: { js: banner },
	plugins: [patchPlugin],
	outfile: "../vendor/css-tree.js"
});

// The fork parses Scope nodes but omits their type from its declarations.
const TYPES_PATCH = {
	name: "Scope node declaration",
	file: "lib/index.d.ts",
	replacements: [
		[
			"export interface SelectorList extends CssParentNodeCommon {\n    type: \"SelectorList\";\n}\n",
			"export interface SelectorList extends CssParentNodeCommon {\n    type: \"SelectorList\";\n}\n\nexport interface Scope extends CssNodeCommon {\n    type: \"Scope\";\n    root: SelectorList | Raw | null;\n    limit: SelectorList | Raw | null;\n}\n",
			1
		],
		[
			"export interface SelectorListPlain extends CssParentNodeCommonPlain {\n    type: \"SelectorList\";\n}\n",
			"export interface SelectorListPlain extends CssParentNodeCommonPlain {\n    type: \"SelectorList\";\n}\n\nexport interface ScopePlain extends CssNodeCommon {\n    type: \"Scope\";\n    root: SelectorListPlain | Raw | null;\n    limit: SelectorListPlain | Raw | null;\n}\n",
			1
		],
		["    | Rule\n    | Selector\n", "    | Rule\n    | Scope\n    | Selector\n", 1],
		["    | RulePlain\n    | SelectorPlain\n", "    | RulePlain\n    | ScopePlain\n    | SelectorPlain\n", 1]
	]
};
const typesPath = packagePath.replace(/package\.json$/, TYPES_PATCH.file);
const typesBanner = [
	`// ${name} ${version} ${TYPES_PATCH.file}, copied by css-tree-build/build.js with the Scope node added`,
	"/// <reference path=\"../core/css-tree-augmentations.d.ts\" />",
	"",
	"/*",
	readFileSync(licensePath, "utf8").trim().split("\n").map(line => (" * " + line).trimEnd()).join("\n"),
	" */",
	"",
	""
].join("\n");
writeFileSync("../vendor/css-tree.d.ts", typesBanner + applyPatch(TYPES_PATCH, readFileSync(typesPath, "utf8")));

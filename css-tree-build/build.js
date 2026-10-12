// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const packagePath = require.resolve("css-tree/package.json");
const licensePath = packagePath.replace(/package\.json$/, "LICENSE");
const { name, version } = JSON.parse(readFileSync(packagePath));

const PATCHES = [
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
		const applied = new Set();
		const patchesByFile = new Map();
		for (const patch of PATCHES) {
			patchesByFile.set(patch.file.source, (patchesByFile.get(patch.file.source) || []).concat(patch));
		}
		for (const [source, patches] of patchesByFile) {
			build.onLoad({ filter: new RegExp(source) }, args => {
				let contents = readFileSync(args.path, "utf8");
				for (const patch of patches) {
					applied.add(patch);
					contents = applyPatch(patch, contents);
				}
				return { contents, loader: "js" };
			});
		}
		build.onEnd(() => {
			for (const patch of PATCHES) {
				if (!applied.has(patch)) {
					throw new Error(`${patch.file} was not loaded — the ${patch.name} patch was not applied`);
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
	"// and with url() decoding keeping an escaped whitespace at the end of the value",
	"// (the decoder trimmed it and lost everything before the escape)",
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

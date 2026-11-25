import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const packagePath = require.resolve("css-tree/package.json");
const licensePath = packagePath.replace(/package\.json$/, "LICENSE");
const { name, version } = JSON.parse(readFileSync(packagePath));

const PATCHES = [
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
	"// with url() decoding keeping an escaped whitespace at the end of the value",
	"// (the decoder trimmed it and lost everything before the escape), and with the rules",
	"// nested in a @supports, @container, @scope or @starting-style inside a style rule read",
	"// as rules (they were read as declarations)",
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

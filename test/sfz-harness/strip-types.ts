// Model-output: Claude Opus 5.5

// The bundles of ../SingleFile are built from what strip-types.js makes of the sources: it removes
// the blanks stripTypeScriptTypes leaves where the types were, so it rewrites the whitespace of
// every module. Whatever it gives has to mean what the blanked code means, for every module of the
// repository and for the code that broke it once: a line comment before a type, a non-ASCII
// character in one, code that stripTypeScriptTypes moves or inserts, tokens that would run together.

import { stripTypeScriptTypes } from "node:module";
import { parse } from "acorn";
import { stripTypes } from "../../strip-types.js";

const ROOT = new URL("../../", import.meta.url);
const SKIPPED_DIRECTORIES = ["node_modules", "vendor", "zip-build", "css-tree-build", "fixtures", "ai-code-reviews"];
const CASES = [
	"function f(x // note\n\t: string) { return x; }",
	"function f( // c\n\tthis: Window) { return 1; }",
	"import {\n\ta, // c\n\ttype B } from \"x\";",
	"class A {\n\tx = 1; // c\n\tdeclare y: number;}",
	"function f() {\n\tgo(); // go\n\ttype Local = string;}",
	"interface X {\n\t// the size — in bytes\n\tsize: number;\n}\nlet a = 1;",
	"let x: \"é\" = \"é\", y: \"😀\" = \"😀\";",
	"let a = 1\ninterface I {}\n[1].forEach(f)",
	"const o = x as T\n(async () => {})();",
	"const f = async (a: string): Promise<{\n\tx: number\n}> => ({ x: 1 });",
	"y = 1!.toString();",
	"x = café!in y;",
	"abstract class A {\n\tabstract f(): void;\n}",
	"\uFEFFlet a: number = 1;"
];
const EXACT = [
	["function f(a: string, { b }: any = {}, c?: number): Promise<void> {}", "function f(a, { b } = {}, c) {}"],
	["const m = new Map<string, any>(), list: string[] = [];", "const m = new Map(), list = [];"],
	["const y = x as unknown as string;", "const y = x;"],
	["class A extends B<string> implements C {\n\tdeclare x: string;\n\tdeclare y: number;\n\n\tconstructor() {}\n}", "class A extends B {\n\tconstructor() {}\n}"],
	["// c\nimport type { T } from \"./t.ts\";\nimport { u } from \"./u.ts\";", "// c\nimport { u } from \"./u.ts\";"]
];

let failures = 0;

let modules = 0;
for await (const path of findModules(ROOT)) {
	const source = await Deno.readTextFile(path);
	const label = path.pathname.slice(ROOT.pathname.length);
	check(label + " means the same once stripped", sameProgram(source), true);
	modules++;
}
check("modules found", modules > 100, true);
for (const source of CASES) {
	check(JSON.stringify(source) + " means the same once stripped", sameProgram(source), true);
}
for (const [source, expected] of EXACT) {
	check(JSON.stringify(source) + " leaves nothing behind", stripTypes(source), expected);
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
Deno.exit(failures ? 1 : 0);

async function* findModules(directory: URL): AsyncGenerator<URL> {
	for await (const entry of Deno.readDir(directory)) {
		if (entry.isDirectory && !entry.name.startsWith(".") && !SKIPPED_DIRECTORIES.includes(entry.name)) {
			yield* findModules(new URL(entry.name + "/", directory));
		} else if (entry.isFile && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
			yield new URL(entry.name, directory);
		}
	}
}

function sameProgram(source: string): boolean | string {
	try {
		return getTree(stripTypes(source)) == getTree(stripTypeScriptTypes(source));
	} catch (error) {
		return error.message;
	}
}

function getTree(code: string): string {
	const tree = parse(code, { ecmaVersion: "latest", sourceType: "module" });
	return JSON.stringify(tree, (key, value) => key == "start" || key == "end" ? undefined : typeof value == "bigint" ? String(value) : value);
}

function check(label: string, actual: any, expected: any): void {
	const ok = actual === expected;
	if (!ok) {
		failures++;
	}
	console.log((ok ? "PASS " : "FAIL ") + label + (ok ? "" : ": " + JSON.stringify(actual) + " (expected " + JSON.stringify(expected) + ")"));
}

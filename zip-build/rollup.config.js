// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
/* global URL */

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import terser from "@rollup/plugin-terser";

const reservedPropertyNames = [...JSON.parse(readFileSync(new URL("./reserved-property-names.json", import.meta.url))), "inflateRaw"];

const bundledTerserOptions = {
	compress: {
		unsafe: true,
		unsafe_arrows: true,
		unsafe_comps: true,
		unsafe_symbols: true,
		unsafe_proto: true,
		keep_fargs: false,
		passes: 3,
		ecma: 2019
	},
	mangle: {
		properties: {
			keep_quoted: "strict",
			reserved: reservedPropertyNames
		}
	},
	// zip.min.js is inlined into self-extracting pages, which declare windows-1252: a literal
	// non-ASCII character in the source is re-decoded there, and the CP437 table it belongs to
	// then maps every legacy entry name to garbage. terser prints the shortest form and turns
	// an escape back into the character, so the escaping has to be asked for here
	format: {
		ascii_only: true
	}
};

const zipPackagePath = createRequire(import.meta.url).resolve("@zip.js/zip.js/package.json");
const zipTypesPath = zipPackagePath.replace(/package\.json$/, "index.d.ts");
const zipVersion = JSON.parse(readFileSync(zipPackagePath, "utf8")).version;
const zipLicense = readFileSync(zipPackagePath.replace(/package\.json$/, "LICENSE"), "utf8").trim();

// Generates declarations for ../vendor/zip/zip.js: copies upstream declarations to zip-upstream.d.ts,
// then writes zip.d.ts with the bundle's value exports, all upstream types, and local declarations
// from lib/zip-vendor.d.ts. Bundle exports without declarations fail the build.
function byCodeUnits(left, right) {
	return left < right ? -1 : left > right ? 1 : 0;
}
function declarationNames(source, kinds) {
	return new Set([...source.matchAll(new RegExp("^export (?:declare )?(?:" + kinds + ") (\\w+)", "gm"))].map(match => match[1]));
}
const declarationsPlugin = {
	name: "write-declarations",
	generateBundle(outputOptions, bundle) {
		const upstream = readFileSync(zipTypesPath, "utf8");
		const vendor = readFileSync(new URL("./lib/zip-vendor.d.ts", import.meta.url), "utf8");
		const upstreamNames = declarationNames(upstream, "class|function|const");
		const vendorNames = declarationNames(vendor, "class|function|const");
		const reexported = bundle["zip.js"].exports.filter(name => !vendorNames.has(name)).sort(byCodeUnits);
		const undeclared = reexported.filter(name => !upstreamNames.has(name));
		const types = [...declarationNames(upstream, "interface|type")].sort(byCodeUnits);
		if (undeclared.length) {
			throw new Error("zip.js exports " + undeclared.join(", ") + " without a declaration: add one to lib/zip-vendor.d.ts");
		}
		writeFileSync(new URL("../vendor/zip/zip-upstream.d.ts", import.meta.url),
			`// @zip.js/zip.js ${zipVersion} index.d.ts, copied by zip-build/rollup.config.js\n\n/*\n` +
			zipLicense.split("\n").map(line => (" * " + line).trimEnd()).join("\n") + "\n */\n\n" + upstream);
		writeFileSync(new URL("../vendor/zip/zip.d.ts", import.meta.url),
			"// The exports of zip.js, written by zip-build/rollup.config.js from zip-upstream.d.ts and lib/zip-vendor.d.ts\n\n" +
			"export {\n\t" + reexported.join(",\n\t") + "\n} from \"./zip-upstream.js\";\n" +
			"export type {\n\t" + types.join(",\n\t") + "\n} from \"./zip-upstream.js\";\n\n" + vendor);
	}
};

const GLOBALS = "const { Array, Object, String, Number, BigInt, Math, Date, Map, Set, Response, URL, Error, Uint8Array, Uint16Array, Uint32Array, DataView, Blob, Promise, TextEncoder, TextDecoder, crypto, btoa, TransformStream, ReadableStream, WritableStream, CompressionStream, DecompressionStream, navigator, Worker, setTimeout, clearTimeout } = typeof globalThis !== 'undefined' ? globalThis : self;";
const GLOBALS_WORKER = "const { Array, Object, Number, Math, Error, Uint8Array, Uint16Array, Uint32Array, Int32Array, Map, DataView, Promise, TextEncoder, crypto, postMessage, TransformStream, ReadableStream, WritableStream, CompressionStream, DecompressionStream } = self;";

export default [{
	input: "lib/zip.js",
	output: [{
		intro: GLOBALS,
		file: "../vendor/zip/zip.min.js",
		format: "umd",
		name: "zip",
		plugins: [terser(bundledTerserOptions)]
	}]
}, {
	input: "lib/zip-vendor.js",
	output: [{
		intro: GLOBALS,
		file: "../vendor/zip/zip.js",
		format: "es",
		plugins: [declarationsPlugin]
	}]
}, {
	input: "lib/zip-vendor-worker.js",
	output: [{
		intro: GLOBALS_WORKER,
		file: "../vendor/zip/z-worker.js",
		format: "iife",
		plugins: [terser(bundledTerserOptions)]
	}]
}];

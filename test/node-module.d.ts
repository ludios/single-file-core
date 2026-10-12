// Model-output: Claude Opus 5.5

// Deno implements node:module, whose types come with @types/node; the suites only use this function
declare module "node:module" {
	export function stripTypeScriptTypes(code: string): string;
}

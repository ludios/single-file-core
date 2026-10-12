// Model-output: Claude Opus 5.5
// Model-output: Claude Fable 5.1
// compression.ts captures DOMParser from globalThis when the module is evaluated and Deno has
// none, so this module is imported before it. The stub is enough to tell whether the text body
// is written at all; it does not reproduce what a real DOM extraction produces.
Object.assign(globalThis, {
	DOMParser: class {
		parseFromString(content: string) {
			return {
				body: {
					innerText: content.replace(/<[^>]*>/g, " "),
					querySelectorAll: (): Element[] => []
				}
			};
		}
	}
});

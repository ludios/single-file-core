// Model-output: Claude Fable 5.1
// The modules that reach core/helper.ts pull in the frame hooks, and those install themselves against
// window and document as they are evaluated. A suite that imports such a module without a DOM imports
// this first, which runs before the suite's own code wherever the import is written, and takes the
// module with a dynamic import, after whatever else it needs on the global. The stubs are the least
// the hooks touch while they install themselves; nothing here is a DOM.
Object.assign(globalThis, {
	window: globalThis,
	document: {},
	Document: class Document { },
	MutationObserver: class MutationObserver { observe(): void { } }
});

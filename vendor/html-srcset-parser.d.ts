// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Types for the vendored srcset parser.

// A srcset image URL with parsed width, height, and density, or verbatim invalid descriptors.
export interface SrcsetCandidate {
	url: string;
	w?: number;
	h?: number;
	d?: number;
	descriptors?: string[];
}

export function process(input: string): SrcsetCandidate[];
export function serialize(srcset: SrcsetCandidate[]): string;

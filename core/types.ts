// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Types shared by core modules.
import type * as cssTree from "../vendor/css-tree.js";

// A css-tree node whose block and children can be read without narrowing its type.
export type CssNodeProbe = cssTree.CssNode & { block?: cssTree.Block | null; children?: cssTree.List<cssTree.CssNode> | null };

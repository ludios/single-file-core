// Model-output: Claude Fable 5.1
// The page side of a round trip. harness.ts bundles this into one script and runs it in the page
// under test, where it exposes the same entry point the extension's content script gets.
import * as singlefile from "../../single-file.ts";

(globalThis as any).singlefile = singlefile;

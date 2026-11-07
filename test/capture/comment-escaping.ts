import "./dom.ts";

// A comment the parser produced never holds "-->", but a script can create one that does, or one
// starting with ">" or "->" or ending with "<!-". The serializer used to write it out as is, so the
// comment ended early and the rest of its text came back as markup when the saved page was opened,
// where the CSP allows inline scripts. Comments are kept by default now, so the data is escaped the
// way the archive extractor escapes its own, and what was one comment is one comment again. A
// processing instruction a script creates ends at the first ">" once parsed again, as one or, in
// older parsers and in happy-dom, as a bogus comment, so a ">" in its data is written as "&gt;".
const { process } = await import("../../modules/html-serializer.ts");

const CASES: [string, string][] = [
	["--><script>alert(1)</script>", "<!---- ><script>alert(1)</script>-->"],
	["--!><b>b</b>", "<!----! ><b>b</b>-->"],
	["><i>i</i>", "<!-- ><i>i</i>-->"],
	["->x", "<!-- ->x-->"],
	["x<!-", "<!--x<!- -->"]
];
const doc = new globalThis.DOMParser().parseFromString("<!DOCTYPE html><html><head></head><body></body></html>", "text/html");
CASES.forEach(([data]) => doc.body.append(doc.createComment(data)));
doc.body.append(doc.createProcessingInstruction("pi", "a><script>alert(2)</script>"));
const content = process(doc, false);
const reparsed = new globalThis.DOMParser().parseFromString(content, "text/html");

let failed = false;

CASES.forEach(([data, serialized]) => check("escaped: " + JSON.stringify(data), content.includes(serialized), true));
check("escaped: the data of a processing instruction", content.includes("<?pi a&gt;<script&gt;alert(2)</script&gt;?>"), true);
check("reparsed, the body holds no element", reparsed.body.children.length, 0);
check("and as many comments as were written", Array.from(reparsed.body.childNodes).filter(node => node.nodeType == 8).length, CASES.length + 1);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check<T>(label: string, actual: T, expected: T): void {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}

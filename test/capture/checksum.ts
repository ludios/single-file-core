import { crc32 } from "node:zlib";

// A saved page carries the CRC-32 of its own bytes in the first attribute of its root start tag,
// and a filler in the second which makes that true: the CRC-32 anyone computes on the stored file,
// here with zlib's, is the value the file shows. The value is the one the file has with the 20
// digits of the two attributes written as "0", so a writer has no choice to make and two of them
// agree. The slot is the one at the start of the file, within its first 1024 bytes, behind an
// optional byte order mark and doctype, and the same text anywhere else is content.
const { setChecksum, setBytesChecksum, getChecksumStatus, CHECKSUM_PLACEHOLDER, FILLER_PLACEHOLDER } = await import("../../modules/checksum.ts");

const SLOT = "data-sf-crc32=\"" + CHECKSUM_PLACEHOLDER + "\" data-sf-crc32-filler=\"" + FILLER_PLACEHOLDER + "\"";
const ROOT = "<html " + SLOT + " data-sf-header=\"1\" lang=\"en\">";
const BODY = "<head><meta charset=\"utf-8\"></head><body><p>" + SLOT + "</p>café 😀</body></html>";
const XHTML_DOCTYPE = "<!DOCTYPE html PUBLIC \"-//W3C//DTD XHTML 1.0 Strict//EN\" \"http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd\"> ";
const ATTRIBUTES_PATTERN = /data-sf-crc32="([0-9a-f]{8})" data-sf-crc32-filler="([0-7]{12})"/;
const encoder = new TextEncoder();

let failed = false;

const FILLED_PAGES: [string, string][] = [
	["a page with a doctype", "<!DOCTYPE html> " + ROOT + BODY],
	["a page without a doctype", ROOT + BODY],
	["a page with a byte order mark", "\ufeff<!DOCTYPE html> " + ROOT + BODY],
	["a page with an XHTML doctype", XHTML_DOCTYPE + ROOT + BODY],
	["a page with a lowercase doctype and line breaks", "<!doctype html>\n\n" + ROOT + BODY],
	["a page with nothing after the root start tag", "<!DOCTYPE html> " + ROOT],
	["the wrapper of a self-extracting page", "<html " + SLOT + " data-sfz><meta charset=utf-8>"]
];
FILLED_PAGES.forEach(([label, page]) => {
	const content = setChecksum(page);
	const data = encoder.encode(content);
	const [, value, filler] = content.match(ATTRIBUTES_PATTERN);
	check(label + ": the CRC-32 of the file is the value it shows", crc32(data).toString(16).padStart(8, "0"), value);
	check(label + ": the value is the CRC-32 with the digits at 0", crc32(encoder.encode(page)).toString(16).padStart(8, "0"), value);
	check(label + ": nothing but the two attributes changed", content.replace(ATTRIBUTES_PATTERN, SLOT), page);
	check(label + ": the status is ok", getChecksumStatus(data), "ok");
	check(label + ": filled again from other digits, it is the same", setChecksum(content.replace(value, "ffffffff").replace(filler, "777777777777")), content);
	const bytes = encoder.encode(page);
	check(label + ": its bytes have a slot", setBytesChecksum(bytes), true);
	check(label + ": and get the same digits", new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes), content);
	data[data.length - 1] ^= 1;
	check(label + ": a changed byte is a mismatch", getChecksumStatus(data), "mismatch");
	check(label + ": a truncated file is a mismatch", getChecksumStatus(data.subarray(0, data.length - 1)), "mismatch");
});

// A page without the slot is left as it is. Its status is "none" when its root start tag does not
// name the checksum, and "mismatch" when it does: a tool which rewrote the start tag of a saved page
// (dropped the quotes, moved the attributes, changed the case) changed the file.
const UNFILLED_PAGES: [string, string, string][] = [
	["a page saved by upstream", "<!DOCTYPE html> <html lang=\"en\"><head></head><body><p><html " + SLOT + "></p></body></html>", "none"],
	["a page whose slot is past the first 1024 bytes", "<!DOCTYPE html" + " ".repeat(1024) + "> " + ROOT + BODY, "none"],
	["a page with text before the doctype", "x<!DOCTYPE html> " + ROOT + BODY, "none"],
	["a page without a root start tag", "<!DOCTYPE html> <script>/* <html " + SLOT + "> */</script>", "none"],
	["an empty page", "", "none"],
	["a page whose slot is not the first attribute", "<!DOCTYPE html> <html lang=\"en\" " + SLOT + "><head></head></html>", "mismatch"],
	["a page whose attributes lost their quotes", "<!DOCTYPE html> <html data-sf-crc32=00000000 data-sf-crc32-filler=000000000000><head></head></html>", "mismatch"],
	["a page whose root start tag is in upper case", "<!DOCTYPE html> <HTML " + SLOT.toUpperCase() + "><head></head></html>", "mismatch"],
	["a page whose value has a digit which is not one", "<!DOCTYPE html> " + ROOT.replace(CHECKSUM_PLACEHOLDER, "0000000g") + BODY, "mismatch"],
	["a page whose slot ends past the first 1024 bytes once encoded", "<!DOCTYPE html SYSTEM \"" + "é".repeat(480) + "\"> " + ROOT + BODY, "mismatch"]
];
UNFILLED_PAGES.forEach(([label, page, status]) => {
	check(label + ": is left as it is", setChecksum(page), page);
	check(label + ": has no slot in its bytes", setBytesChecksum(encoder.encode(page)), false);
	check(label + ": its status", getChecksumStatus(encoder.encode(page)), status);
});
check("a string starting with the characters of the bytes of a byte order mark: is left as it is", setChecksum("\xef\xbb\xbf" + ROOT), "\xef\xbb\xbf" + ROOT);

// one writer and another agree on the filler: of those which give the value, the smallest
check("the value and the filler of a known page", setChecksum("<!DOCTYPE html> " + ROOT + BODY).match(ATTRIBUTES_PATTERN).slice(1), ["eeee5415", "113401741667"]);
{
	const content = setChecksum("<!DOCTYPE html> " + ROOT + BODY);
	const [, , filler] = content.match(ATTRIBUTES_PATTERN);
	let smallerFillers = 0;
	// a sample of the smaller fillers: those which differ in the last four digits only
	for (let candidate = 0; candidate < parseInt(filler.substring(8), 8); candidate++) {
		const candidateContent = content.replace(filler, filler.substring(0, 8) + candidate.toString(8).padStart(4, "0"));
		if (getChecksumStatus(encoder.encode(candidateContent)) == "ok") {
			smallerFillers++;
		}
	}
	check("the smaller fillers with the same first digits which give the value", smallerFillers, 0);
}

// the encoder is given the page a part at a time, and a part must not end inside a surrogate pair,
// nor take the first half of the next pair along with a high surrogate which has no other half
for (const padding of [0, 1, 2, 3]) {
	const page = "<!DOCTYPE html> " + ROOT + "x".repeat(padding) + "😀".repeat(1024 * 1024 + 7) + "\ud83d";
	const content = setChecksum(page);
	check("a long page of surrogate pairs, shifted by " + padding + ": the status is ok", getChecksumStatus(encoder.encode(content)), "ok");
	const lonePage = "<!DOCTYPE html> " + ROOT + "x".repeat(1024 * 1024 - 2 + padding) + "\ud83d😀".repeat(3);
	check("a lone high surrogate before a pair, shifted by " + padding + ": the status is ok", getChecksumStatus(encoder.encode(setChecksum(lonePage))), "ok");
}

// pages of many contents and two places of the slot all get a filler
let state = 1;
let unsolved = 0;
for (let indexPage = 0; indexPage < 3000; indexPage++) {
	let text = "";
	for (let indexCharacter = 0; indexCharacter < indexPage % 40; indexCharacter++) {
		state = Math.imul(state, 1103515245) + 12345 >>> 0;
		text += String.fromCharCode(32 + (state >>> 16) % 95);
	}
	const data = encoder.encode((indexPage % 2 ? "\ufeff" : "") + ROOT + text);
	setBytesChecksum(data);
	if (getChecksumStatus(data) != "ok") {
		unsolved++;
	}
}
check("of 3000 pages, those whose status is not ok", unsolved, 0);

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

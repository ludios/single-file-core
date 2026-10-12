// Model-output: Claude Opus 5.5
// The sources are TypeScript limited to erasable syntax, so removing the types gives the JavaScript.
// stripTypeScriptTypes replaces them with blanks, to keep every position where it was; this removes
// the blanks as well, with the whitespace they leave behind, so that the code reads as if it had
// been written without types. That matters for the functions whose source text is pasted into
// saved pages: annotations on their parameters, variables and return values, and type arguments,
// leave nothing behind there.

import { stripTypeScriptTypes } from "node:module";

export {
	stripTypes
};

const CLOSING_PUNCTUATION = /^[)\]},;.]/;
const OPENING_BRACKET = /[([{]$/;
const IDENTIFIER_END = /[\w$]$/;
const IDENTIFIER_START = /^[\w$]/;

function stripTypes(source) {
	const blanked = stripTypeScriptTypes(source);
	if (blanked.length != source.length) {
		throw new Error("stripTypeScriptTypes did not keep the positions");
	}
	let code = "";
	let index = 0;
	while (index < source.length) {
		if (blanked[index] == source[index]) {
			code += source[index];
			index++;
		} else {
			// a type: it ends with the last blanked character that only whitespace separates from it
			let end = index;
			for (let next = index; next < source.length && (blanked[next] != source[next] || isWhitespace(source[next])); next++) {
				if (blanked[next] != source[next]) {
					if (!isWhitespace(blanked[next])) {
						throw new Error("stripTypeScriptTypes moved code at offset " + next);
					}
					end = next + 1;
				}
			}
			const before = code.match(/\s*$/)[0];
			const after = source.slice(end).match(/^\s*/)[0];
			const head = code.slice(0, code.length - before.length);
			const tail = source.slice(end + after.length);
			code = head + getWhitespace(head, before, after, tail);
			index = end + after.length;
		}
	}
	return code;
}

function getWhitespace(head, before, after, tail) {
	let whitespace;
	if (!before) {
		whitespace = head ? after : after.replace(/^[ \t]+/, "");
	} else if (!after) {
		whitespace = CLOSING_PUNCTUATION.test(tail) || !tail ? "" : before;
	} else if (after.includes("\n") && !before.includes("\n")) {
		whitespace = after;
	} else {
		whitespace = before;
	}
	if (OPENING_BRACKET.test(head) && !whitespace.includes("\n")) {
		whitespace = "";
	}
	if (!whitespace && IDENTIFIER_END.test(head) && IDENTIFIER_START.test(tail)) {
		whitespace = " ";
	}
	return whitespace;
}

function isWhitespace(character) {
	return character == " " || character == "\t" || character == "\n" || character == "\r";
}

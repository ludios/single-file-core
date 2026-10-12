// Model-output: Claude Opus 5.5
// The sources are TypeScript limited to erasable syntax, so removing the types gives the JavaScript.
// stripTypeScriptTypes replaces them with blanks, to keep every position where it was; this removes
// the blanks as well, with the whitespace they leave behind, so that the code reads as if it had
// been written without types. That matters for the functions whose source text is pasted into
// saved pages: annotations on their parameters, variables and return values, and type arguments,
// leave nothing behind there. Where stripTypeScriptTypes had to move or insert code to keep the
// JavaScript valid, the blanked code is returned as it is.
//
// It is JavaScript so that Node can load it from node_modules, where it strips no types itself.

import { stripTypeScriptTypes } from "node:module";

export {
	stripTypes
};

const CLOSING_PUNCTUATION = /^[)\]},;.]/;
const OPENING_BRACKET = /[([{]$/;
// the pairs of characters that would read as one token, or start a comment, once nothing separates them
const GLUED = /^(?:[\p{ID_Continue}$\u200c\u200d]{2}|\d\.|\+\+|--|\/\/|\/\*)$/u;

/**
 * Whether a character is whitespace, Unicode whitespace included: stripTypeScriptTypes blanks a
 * character that takes several bytes in UTF-8 with a whitespace character of the same width.
 * @param {string} character a UTF-16 code unit
 * @returns {boolean}
 */
function isWhitespace(character) {
	return /\s/.test(character);
}

/**
 * The whitespace to put where a type was removed, between the code before it and the code after it.
 * @param {string} head the code written so far, without its trailing whitespace
 * @param {string} before the trailing whitespace of the code written so far
 * @param {string} after the whitespace of the source that follows the type
 * @param {string} tail the first character of the source after that whitespace, or "" at the end
 * @returns {string}
 */
function getWhitespace(head, before, after, tail) {
	let whitespace;
	if (!before) {
		whitespace = head ? after : after.replace(/^[^\S\n]+/, "");
	} else if (!after) {
		whitespace = CLOSING_PUNCTUATION.test(tail) || !tail ? "" : before;
	} else if (before.includes("\n") && after.includes("\n")) {
		// the line breaks before the type, and the indentation of the code after it
		whitespace = before.slice(0, before.lastIndexOf("\n") + 1) + after.slice(after.lastIndexOf("\n") + 1);
	} else if (after.includes("\n")) {
		whitespace = after;
	} else {
		whitespace = before;
	}
	if (OPENING_BRACKET.test(head) && !whitespace.includes("\n")) {
		whitespace = "";
	}
	// a line break before the type may end a line comment
	if (before.includes("\n") && !whitespace.includes("\n")) {
		whitespace = before;
	}
	if (!whitespace && head && tail && GLUED.test(head.at(-1) + tail)) {
		whitespace = " ";
	}
	return whitespace;
}

/**
 * Removes the types of TypeScript limited to erasable syntax, with the blanks they leave.
 * @param {string} source the TypeScript code
 * @returns {string} the JavaScript code
 */
function stripTypes(source) {
	const blanked = stripTypeScriptTypes(source);
	if (blanked.length != source.length) {
		return blanked;
	}
	const output = [];
	let index = 0;
	while (index < source.length) {
		if (blanked[index] == source[index]) {
			output.push(source[index]);
			index++;
		} else if (!isWhitespace(blanked[index])) {
			// code stripTypeScriptTypes moved or inserted
			return blanked;
		} else {
			// a type: it ends with the last blanked character that only whitespace separates from it
			let end = index;
			for (let next = index; next < source.length && (blanked[next] != source[next] || isWhitespace(source[next])); next++) {
				if (blanked[next] != source[next]) {
					if (!isWhitespace(blanked[next])) {
						return blanked;
					}
					end = next + 1;
				}
			}
			let before = "";
			while (output.length && isWhitespace(output[output.length - 1])) {
				before = output.pop() + before;
			}
			let afterEnd = end;
			while (afterEnd < source.length && isWhitespace(source[afterEnd])) {
				afterEnd++;
			}
			const whitespace = getWhitespace(output.length ? output[output.length - 1] : "", before, source.slice(end, afterEnd), source.slice(afterEnd, afterEnd + 1));
			if (whitespace) {
				output.push(whitespace);
			}
			index = afterEnd;
		}
	}
	return output.join("");
}

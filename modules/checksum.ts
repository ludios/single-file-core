/*
 * Copyright 2010-2022 Gildas Lormeau
 * contact : gildas.lormeau <at> gmail.com
 * 
 * This file is part of SingleFile.
 *
 *   The code in this file is free software: you can redistribute it and/or 
 *   modify it under the terms of the GNU Affero General Public License 
 *   (GNU AGPL) as published by the Free Software Foundation, either version 3
 *   of the License, or (at your option) any later version.
 * 
 *   The code in this file is distributed in the hope that it will be useful, 
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of 
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero 
 *   General Public License for more details.
 *
 *   As additional permission under GNU AGPL version 3 section 7, you may 
 *   distribute UNMODIFIED VERSIONS OF THIS file without the copy of the GNU 
 *   AGPL normally required by section 4, provided you include this license 
 *   notice and a URL through which recipients can access the Corresponding 
 *   Source.
 */

// A saved page says in the first two attributes of its root start tag what the CRC-32 of the whole
// file is, so that an edit made by hand, a truncated copy or a tool that rewrote the file shows up
// when anything that computes a CRC-32 is run on it:
//
//   <html data-sf-crc32="e5cc6a43" data-sf-crc32-filler="114724577320" ...>
//
// The value sits in the bytes it covers. A CRC is linear, so the 12 octal digits of the filler can
// be chosen to cancel the effect of the 8 digits of the value on what follows them: the value is
// the CRC-32 of the file with these 20 digits written as "0", and the filler makes it the CRC-32
// of the file as it is stored. This catches accidents and nothing else: whoever edits the file can
// compute the two attributes again.

const HEADER_ATTRIBUTE_PREFIX = "data-sf-";
const CHECKSUM_ATTRIBUTE_NAME = HEADER_ATTRIBUTE_PREFIX + "crc32";
const FILLER_ATTRIBUTE_NAME = HEADER_ATTRIBUTE_PREFIX + "crc32-filler";
const VALUE_LENGTH = 8;
const FILLER_LENGTH = 12;
const FILLER_DIGIT_BITS = 3;
const CHECKSUM_PLACEHOLDER = "0".repeat(VALUE_LENGTH);
const FILLER_PLACEHOLDER = "0".repeat(FILLER_LENGTH);
// the two attributes as a root start tag has them before the checksum is filled
const EMPTY_SLOT = CHECKSUM_ATTRIBUTE_NAME + "=\"" + CHECKSUM_PLACEHOLDER + "\" " + FILLER_ATTRIBUTE_NAME + "=\"" + FILLER_PLACEHOLDER + "\"";
// The slot is where a reader without an HTML parser finds it: after an optional byte order mark and
// an optional doctype, within the first bytes of the file. The same text further on is page content.
// The mark is U+FEFF in a string, and its three bytes in a text whose characters stand for bytes.
const SLOT_PATTERN_SOURCE = "(?:<![dD][oO][cC][tT][yY][pP][eE][^>]*>)?[\\t\\n\\f\\r ]*<html " +
	CHECKSUM_ATTRIBUTE_NAME + "=\"[0-9a-f]{" + VALUE_LENGTH + "}\" " + FILLER_ATTRIBUTE_NAME + "=\"[0-7]{" + FILLER_LENGTH + "}\"[\\t\\n\\f\\r />]";
const SLOT_PATTERN = new RegExp("^\\ufeff?" + SLOT_PATTERN_SOURCE);
const BYTES_SLOT_PATTERN = new RegExp("^(?:\\xef\\xbb\\xbf)?" + SLOT_PATTERN_SOURCE);
// a root start tag which names the checksum without holding the slot: a tool rewrote the file
const DAMAGED_SLOT_PATTERN = new RegExp("^(?:\\xef\\xbb\\xbf)?(?:<![dD][oO][cC][tT][yY][pP][eE][^>]*>)?[\\t\\n\\f\\r ]*<html[\\t\\n\\f\\r ](?:[^>]*[\\t\\n\\f\\r ])?" + CHECKSUM_ATTRIBUTE_NAME + "[\\t\\n\\f\\r =/>]", "i");
const SLOT_SEPARATOR_LENGTH = ("\" " + FILLER_ATTRIBUTE_NAME + "=\"").length;
const SLOT_END_LENGTH = 2;
const MAX_SLOT_END = 1024;
const CHARACTER_0 = 0x30;
const INITIAL_STATE = 0xffffffff;
const ENCODED_CHUNK_LENGTH = 1024 * 1024;
const CRC32_TABLE = new Uint32Array(256).map((_, indexTable) => {
	let crc = indexTable;
	for (let indexBits = 0; indexBits < 8; indexBits++) {
		crc = crc & 1 ? 0xEDB88320 ^ (crc >>> 1) : crc >>> 1;
	}
	return crc;
});

const TextEncoder = globalThis.TextEncoder;

let fillerBasis: FillerVector[];

export {
	HEADER_ATTRIBUTE_PREFIX,
	CHECKSUM_ATTRIBUTE_NAME,
	FILLER_ATTRIBUTE_NAME,
	CHECKSUM_PLACEHOLDER,
	FILLER_PLACEHOLDER,
	EMPTY_SLOT,
	setChecksum,
	setBytesChecksum,
	getChecksumStatus
};

// Bits of the filler digits, and how changing them changes the state of the CRC after the filler.
interface FillerVector {
	digits: number[];
	state: number;
}

interface Slot {
	valueOffset: number;
	fillerOffset: number;
	end: number;
}

// Returns the content with the two attributes filled for its UTF-8 bytes, or as it is when it has
// no slot. A string that will be written with a byte order mark has to start with it.
function setChecksum(content: string): string {
	const slot = getSlot(content.substring(0, MAX_SLOT_END), SLOT_PATTERN);
	if (slot) {
		const encoder = new TextEncoder();
		const header = encoder.encode(content.substring(0, slot.end));
		const offset = header.length - slot.end;
		if (header.length <= MAX_SLOT_END) {
			fill(header, slot.valueOffset + offset, slot.fillerOffset + offset, encodeChunks(encoder, content, slot.end));
			content = content.substring(0, slot.valueOffset) +
				getText(header, slot.valueOffset + offset, VALUE_LENGTH) +
				content.substring(slot.valueOffset + VALUE_LENGTH, slot.fillerOffset) +
				getText(header, slot.fillerOffset + offset, FILLER_LENGTH) +
				content.substring(slot.fillerOffset + FILLER_LENGTH);
		}
	}
	return content;
}

// Fills the two attributes in the bytes of a file, and tells whether it has a slot.
function setBytesChecksum(data: Uint8Array): boolean {
	const slot = getSlot(getText(data, 0, Math.min(data.length, MAX_SLOT_END)), BYTES_SLOT_PATTERN);
	if (slot) {
		fill(data.subarray(0, slot.end), slot.valueOffset, slot.fillerOffset, [data.subarray(slot.end)]);
	}
	return Boolean(slot);
}

// Tells whether the CRC-32 of a file is the one it shows. A file has the status "none" when its
// root start tag does not name the checksum, as in a page saved without one, and "mismatch" when
// it does and the slot is not as it was written.
function getChecksumStatus(data: Uint8Array): "none" | "ok" | "mismatch" {
	const text = getText(data, 0, Math.min(data.length, MAX_SLOT_END));
	const slot = getSlot(text, BYTES_SLOT_PATTERN);
	if (slot) {
		const value = parseInt(getText(data, slot.valueOffset, VALUE_LENGTH), 16);
		return ((updateState(INITIAL_STATE, data) ^ INITIAL_STATE) >>> 0) == value ? "ok" : "mismatch";
	} else {
		return DAMAGED_SLOT_PATTERN.test(text) ? "mismatch" : "none";
	}
}

// the offsets are those of bytes when each character of the text stands for a byte
function getSlot(text: string, pattern: RegExp): Slot | undefined {
	const match = text.match(pattern);
	if (match) {
		const end = match[0].length;
		const fillerOffset = end - SLOT_END_LENGTH - FILLER_LENGTH;
		return { valueOffset: fillerOffset - SLOT_SEPARATOR_LENGTH - VALUE_LENGTH, fillerOffset, end };
	}
	return undefined;
}

function fill(header: Uint8Array, valueOffset: number, fillerOffset: number, chunks: Iterable<Uint8Array>): void {
	const fillerEnd = fillerOffset + FILLER_LENGTH;
	header.fill(CHARACTER_0, valueOffset, valueOffset + VALUE_LENGTH);
	header.fill(CHARACTER_0, fillerOffset, fillerEnd);
	const stateAfterFiller = updateState(INITIAL_STATE, header.subarray(0, fillerEnd));
	let state = updateState(stateAfterFiller, header.subarray(fillerEnd));
	for (const chunk of chunks) {
		state = updateState(state, chunk);
	}
	const value = ((state ^ INITIAL_STATE) >>> 0).toString(16).padStart(VALUE_LENGTH, "0");
	for (let indexDigit = 0; indexDigit < VALUE_LENGTH; indexDigit++) {
		header[valueOffset + indexDigit] = value.charCodeAt(indexDigit);
	}
	// what follows the filler gives the same CRC as before once the state after it is the same
	const digits = getFillerDigits(updateState(INITIAL_STATE, header.subarray(0, fillerEnd)) ^ stateAfterFiller);
	digits.forEach((digit, indexDigit) => header[fillerOffset + indexDigit] = CHARACTER_0 + digit);
}

function updateState(state: number, data: Uint8Array): number {
	for (let indexData = 0; indexData < data.length; indexData++) {
		state = (state >>> 8) ^ CRC32_TABLE[(state ^ data[indexData]) & 0xff];
	}
	return state;
}

// Returns the smallest filler after which the state of the CRC differs by stateChange from what it
// is after a filler of zeros. Changing a bit of a digit changes that state by a value which depends
// on nothing but the place of the bit, and the changes of several bits add up, so this solves 32
// linear equations with 36 unknowns. The basis is made of the bits from the last one of the last
// digit up, so a bit left out of it can be traded for lower ones: the solution, which has none of
// those, is the smallest.
function getFillerDigits(stateChange: number): number[] {
	if (!fillerBasis) {
		fillerBasis = [];
		for (let indexDigit = FILLER_LENGTH - 1; indexDigit >= 0; indexDigit--) {
			for (let indexBit = 0; indexBit < FILLER_DIGIT_BITS; indexBit++) {
				const digits = new Array(FILLER_LENGTH).fill(0);
				digits[indexDigit] = 1 << indexBit;
				const vector = reduce({ digits, state: updateState(0, new Uint8Array(digits)) });
				if (vector.state) {
					fillerBasis.push(vector);
				}
			}
		}
	}
	const solution = reduce({ digits: new Array(FILLER_LENGTH).fill(0), state: stateChange });
	if (solution.state) {
		throw new Error("No filler gives this state of the CRC");
	}
	return solution.digits;
}

// Cancels in a vector the lowest bit of the state of each vector of the basis, in the order they
// were found.
function reduce(vector: FillerVector): FillerVector {
	let { digits, state } = vector;
	fillerBasis.forEach(basisVector => {
		if (state & basisVector.state & -basisVector.state) {
			state ^= basisVector.state;
			digits = digits.map((digit, indexDigit) => digit ^ basisVector.digits[indexDigit]);
		}
	});
	return { digits, state };
}

function getText(data: Uint8Array, offset: number, length: number): string {
	let text = "";
	for (let indexData = offset; indexData < offset + length; indexData++) {
		text += String.fromCharCode(data[indexData]);
	}
	return text;
}

// The UTF-8 bytes of the content from an offset, a part at a time. A part never ends between the
// two halves of a surrogate pair, which would each be encoded as U+FFFD.
function* encodeChunks(encoder: TextEncoder, content: string, offset: number): Generator<Uint8Array> {
	while (offset < content.length) {
		let end = Math.min(offset + ENCODED_CHUNK_LENGTH, content.length);
		if (end < content.length && (content.charCodeAt(end) & 0xfc00) == 0xdc00) {
			end++;
		}
		yield encoder.encode(content.substring(offset, end));
		offset = end;
	}
}

// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Declarations for the bundle's added exports and corrected writer types.
import type { Initializable, Reader } from "./zip-upstream.js";

// Raw DEFLATE from fflate, for entry data handled outside zip.js's streams.
export function deflateRaw(data: Uint8Array, options?: { level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9; mem?: number; dictionary?: Uint8Array }): Uint8Array;
export function inflateRaw(data: Uint8Array, options?: { out?: Uint8Array; dictionary?: Uint8Array }): Uint8Array;
// Runs a reader's or writer's init() once.
export function initStream(stream: Initializable, initSize?: number): Promise<void>;
export function readUint8Array(reader: Reader<unknown>, offset: number, size: number): Promise<Uint8Array>;

// Corrects upstream's async init() and getData() signatures; offset counts bytes written into array,
// the buffer, which grows ahead of them.
export class Uint8ArrayWriter {
	constructor(defaultBufferSize?: number);
	writable: WritableStream;
	size: number;
	offset: number;
	array: Uint8Array<ArrayBuffer>;
	init(size?: number): void;
	writeUint8Array(array: Uint8Array): Promise<void>;
	getData(): Uint8Array<ArrayBuffer>;
}

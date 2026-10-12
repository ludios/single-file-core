// Model-output: Claude Fable 5.1
// One http origin on the loopback interface for the pages a suite builds and the saved pages it
// gets back. A data: URL would do for a page alone, but a stylesheet an @import reaches, a font or
// an image has to come from somewhere the page can fetch, and the capture's own fetch needs an
// origin too. Pages are put in memory; a directory can be mounted under a prefix for corpora such
// as web-platform-tests, which refer to their support files by absolute path.

const CONTENT_TYPES: Record<string, string> = {
	html: "text/html; charset=utf-8",
	htm: "text/html; charset=utf-8",
	xht: "application/xhtml+xml",
	xhtml: "application/xhtml+xml",
	css: "text/css; charset=utf-8",
	js: "text/javascript; charset=utf-8",
	mjs: "text/javascript; charset=utf-8",
	json: "application/json",
	svg: "image/svg+xml",
	png: "image/png",
	gif: "image/gif",
	jpg: "image/jpeg",
	webp: "image/webp",
	woff: "font/woff",
	woff2: "font/woff2",
	ttf: "font/ttf",
	otf: "font/otf",
	txt: "text/plain; charset=utf-8"
};

interface Entry {
	body: string | Uint8Array;
	contentType: string;
	status?: number;
}

export { startServer, Server, contentTypeOf };

class Server {
	#server: Deno.HttpServer;
	#entries = new Map<string, Entry>();
	#mounts: { prefix: string, directory: string }[] = [];
	readonly origin: string;

	constructor(hostname: string) {
		this.#server = Deno.serve({ hostname, port: 0, onListen() { } }, request => this.#respond(request));
		this.origin = "http://" + hostname + ":" + (this.#server.addr as Deno.NetAddr).port;
	}

	// Serves the body at the path, which starts with "/", and returns its absolute URL.
	put(path: string, body: string | Uint8Array, contentType = CONTENT_TYPES.html, status?: number): string {
		if (!path.startsWith("/")) {
			throw new Error("a served path starts with /: " + path);
		}
		this.#entries.set(path, { body, contentType, status });
		return this.origin + path;
	}

	remove(path: string): void {
		this.#entries.delete(path);
	}

	// Serves the files under the directory at paths starting with the prefix, which starts with "/".
	mount(prefix: string, directory: string): void {
		this.#mounts.push({ prefix: prefix.replace(/\/$/, ""), directory: directory.replace(/\/$/, "") });
	}

	async close(): Promise<void> {
		await this.#server.shutdown();
	}

	async #respond(request: Request): Promise<Response> {
		const path = decodeURIComponent(new URL(request.url).pathname);
		const entry = this.#entries.get(path) || await this.#readMounted(path);
		if (!entry) {
			return new Response("not served: " + path, { status: 404, headers: { "content-type": CONTENT_TYPES.txt } });
		}
		return new Response(entry.body as BodyInit, { status: entry.status || 200, headers: { "content-type": entry.contentType, "cache-control": "no-store" } });
	}

	async #readMounted(path: string): Promise<Entry | undefined> {
		for (const { prefix, directory } of this.#mounts) {
			if (path.startsWith(prefix + "/") && !path.includes("..")) {
				try {
					const body = await Deno.readFile(directory + path.substring(prefix.length));
					return { body, contentType: contentTypeOf(path) };
				} catch {
					// not under this mount
				}
			}
		}
		return undefined;
	}
}

function contentTypeOf(path: string): string {
	const extension = path.substring(path.lastIndexOf(".") + 1).toLowerCase();
	return CONTENT_TYPES[extension] || "application/octet-stream";
}

function startServer(): Server {
	return new Server("127.0.0.1");
}

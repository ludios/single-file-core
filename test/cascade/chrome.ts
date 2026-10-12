// Model-output: Claude Fable 5.1
// A headless Chrome driven over the DevTools protocol with nothing but Deno's WebSocket. The suites in
// this directory need a browser's own cascade as their oracle, and this wraps the five or six
// protocol methods they use rather than pulling in a driver library. The protocol is documented at
// https://chromedevtools.github.io/devtools-protocol/; a message is {id, method, params, sessionId}
// and an event is the same without an id, each addressed to a tab by its sessionId.

const CHROME_BINARY = Deno.env.get("CHROME") || "google-chrome";
const VIEWPORT = { width: 1280, height: 800 };
const CALL_TIMEOUT_MS = 30_000;
const LAUNCH_TIMEOUT_MS = 20_000;

interface Message {
	id?: number;
	method?: string;
	params?: any;
	sessionId?: string;
	result?: any;
	error?: { message: string };
}

interface PendingCall {
	method: string;
	resolve: (result: any) => void;
	reject: (error: Error) => void;
}

export { launchChrome, Browser, Tab };

class Browser {
	#process: Deno.ChildProcess;
	#socket: WebSocket;
	#userDataDir: string;
	#nextId = 1;
	#pending = new Map<number, PendingCall>();
	// listeners for the next event of a method on a session, keyed "sessionId/method"
	#waiters = new Map<string, ((params: any) => void)[]>();

	constructor(process: Deno.ChildProcess, socket: WebSocket, userDataDir: string) {
		this.#process = process;
		this.#socket = socket;
		this.#userDataDir = userDataDir;
		socket.addEventListener("message", event => this.#receive(JSON.parse(event.data)));
		socket.addEventListener("close", () => {
			for (const call of this.#pending.values()) {
				call.reject(new Error("Chrome closed the DevTools connection during " + call.method));
			}
			this.#pending.clear();
		});
	}

	// Opens an about:blank tab with a fixed viewport, so that layout is the same in every run.
	async newTab(): Promise<Tab> {
		const { targetId } = await this.send("Target.createTarget", { url: "about:blank" });
		const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
		const tab = new Tab(this, sessionId, targetId);
		await tab.send("Page.enable");
		await tab.send("Runtime.enable");
		await tab.send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 1, mobile: false });
		return tab;
	}

	// Calls a protocol method, on a tab when sessionId is given and on the browser otherwise, and
	// resolves to its result or rejects with the protocol's error message.
	send(method: string, params: any = {}, sessionId?: string): Promise<any> {
		const id = this.#nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.#pending.delete(id);
				reject(new Error(method + " did not answer within " + CALL_TIMEOUT_MS + " ms"));
			}, CALL_TIMEOUT_MS);
			this.#pending.set(id, {
				method,
				resolve: result => { clearTimeout(timer); resolve(result); },
				reject: error => { clearTimeout(timer); reject(error); }
			});
			this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
		});
	}

	// Resolves with the params of the next event of that method on that session. Register it before
	// sending the call that causes the event, or the event can arrive first and be lost.
	nextEvent(sessionId: string, method: string): Promise<any> {
		const key = sessionId + "/" + method;
		return new Promise(resolve => {
			const waiters = this.#waiters.get(key) || [];
			waiters.push(resolve);
			this.#waiters.set(key, waiters);
		});
	}

	async close(): Promise<void> {
		try {
			await this.send("Browser.close");
		} catch {
			// the browser may already be gone, which is what was asked for
		}
		this.#socket.close();
		try {
			this.#process.kill();
		} catch {
			// already exited
		}
		await this.#process.status;
		await removeProfile(this.#userDataDir);
	}

	#receive(message: Message): void {
		if (message.id !== undefined) {
			const call = this.#pending.get(message.id);
			this.#pending.delete(message.id);
			if (!call) {
				return;
			}
			if (message.error) {
				call.reject(new Error(call.method + ": " + message.error.message));
			} else {
				call.resolve(message.result);
			}
		} else if (message.method) {
			const key = (message.sessionId || "") + "/" + message.method;
			const waiters = this.#waiters.get(key);
			if (waiters) {
				this.#waiters.delete(key);
				waiters.forEach(resolve => resolve(message.params));
			}
		}
	}
}

class Tab {
	#browser: Browser;
	#sessionId: string;
	#targetId: string;

	constructor(browser: Browser, sessionId: string, targetId: string) {
		this.#browser = browser;
		this.#sessionId = sessionId;
		this.#targetId = targetId;
	}

	send(method: string, params: any = {}): Promise<any> {
		return this.#browser.send(method, params, this.#sessionId);
	}

	// Loads the URL and returns once its load event has fired.
	async navigate(url: string): Promise<void> {
		const loaded = this.#browser.nextEvent(this.#sessionId, "Page.loadEventFired");
		const { errorText } = await this.send("Page.navigate", { url });
		if (errorText) {
			throw new Error("Page.navigate " + url + ": " + errorText);
		}
		await loaded;
	}

	// Runs a script in every document this tab loads from now on, before any of the document's own
	// scripts. Returns the identifier Page.removeScriptToEvaluateOnNewDocument takes.
	async addInitScript(source: string): Promise<string> {
		const { identifier } = await this.send("Page.addScriptToEvaluateOnNewDocument", { source });
		return identifier;
	}

	// Evaluates an expression in the page, awaiting a promise it returns, and resolves to the value
	// serialized by JSON; throws with the page's error message if the expression throws.
	async evaluate(expression: string): Promise<any> {
		const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
		if (exceptionDetails) {
			const exception = exceptionDetails.exception;
			throw new Error("page script threw: " + (exception && (exception.description || exception.value) || exceptionDetails.text));
		}
		return result.value;
	}

	async close(): Promise<void> {
		await this.#browser.send("Target.closeTarget", { targetId: this.#targetId });
	}
}

// Starts a headless Chrome on a throwaway profile and connects to it. The DevTools URL is read from
// the line Chrome prints on stderr, which is the only place it reports the port it chose.
async function launchChrome(): Promise<Browser> {
	const userDataDir = await Deno.makeTempDir({ prefix: "cascade-chrome-" });
	const process = new Deno.Command(CHROME_BINARY, {
		args: [
			"--headless=new",
			"--remote-debugging-port=0",
			"--user-data-dir=" + userDataDir,
			"--no-first-run",
			"--no-default-browser-check",
			"--disable-extensions",
			"--disable-background-networking",
			"--hide-scrollbars",
			"--window-size=" + VIEWPORT.width + "," + VIEWPORT.height,
			"about:blank"
		],
		stdin: "null",
		stdout: "null",
		stderr: "piped"
	}).spawn();
	const url = await readDevToolsURL(process.stderr, userDataDir);
	const socket = new WebSocket(url);
	await new Promise<void>((resolve, reject) => {
		socket.addEventListener("open", () => resolve());
		socket.addEventListener("error", () => reject(new Error("could not connect to " + url)));
	});
	return new Browser(process, socket, userDataDir);
}

// Reads stderr until the "DevTools listening on ws://..." line, then keeps draining it so that
// Chrome never blocks on a full pipe.
async function readDevToolsURL(stderr: ReadableStream<Uint8Array>, userDataDir: string): Promise<string> {
	const reader = stderr.getReader();
	const decoder = new TextDecoder();
	let buffered = "";
	const deadline = Date.now() + LAUNCH_TIMEOUT_MS;
	while (Date.now() < deadline) {
		const { value, done } = await reader.read();
		if (done) {
			break;
		}
		buffered += decoder.decode(value, { stream: true });
		const match = buffered.match(/DevTools listening on (ws:\/\/\S+)/);
		if (match) {
			void drain(reader);
			return match[1];
		}
	}
	reader.releaseLock();
	await Deno.remove(userDataDir, { recursive: true });
	throw new Error(CHROME_BINARY + " printed no DevTools URL:\n" + buffered);
}

// Chrome's helper processes outlive the browser process by a moment and still write to the profile,
// so a removal that races them fails with "directory not empty" and is tried again.
async function removeProfile(directory: string): Promise<void> {
	for (let attempt = 0; attempt < 10; attempt++) {
		try {
			await Deno.remove(directory, { recursive: true });
			return;
		} catch (error) {
			if (error instanceof Deno.errors.NotFound) {
				return;
			}
			await new Promise(resolve => setTimeout(resolve, 200));
		}
	}
}

async function drain(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
	try {
		while (!(await reader.read()).done) {
			// discard
		}
	} catch {
		// the process is gone
	}
}

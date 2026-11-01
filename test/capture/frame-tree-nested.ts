// Model-output: Claude Fable 5.1
// Model-output: Claude Mythos 5.1
// Model-output: Claude Opus 5.5
// A frame asked for its content acknowledges the request to the window that asked it, and sends its
// answer to the top window. Only the top window armed a timeout for the answer when the
// acknowledgement arrived: the session a frame opens for the walk over its own frames had timeouts
// for the requests alone, so when a frame below it acknowledged, nothing waited for the answer, and
// an answer lost on its way (a failing runtime.sendMessage) left getAsync pending for ever. The top
// window now waits for every frame announced to it, by the window that asks it, as long as a request
// and then an answer may take, and takes the frame as empty then; the acknowledgement only clears the
// timeout of the request, as before.
//
// A frame of the top window's origin was also asked twice over: the top window walks the document of
// such a frame itself and asks the frames in it, and the frame, asked by the top window, asks them
// too. Each of those frames was serialized twice and, with deferred content loaded, started loading
// it twice. The frame now answers a session once and acknowledges every request; the walk still asks
// the frames of a document whose own window has no script to ask them.
//
// The windows are simulated. The module is evaluated once per window, with the globals it reads
// swapped before each evaluation, and the listener it adds for "message" is taken instead of being
// added, so that a message posted to a window reaches that window alone. A frame of another origin
// is an iframe element whose contentDocument is null and whose contentWindow is the view the other
// windows have of it: postMessage and stop. The timers of the module are 2 s and 10 s; they run
// TIMER_SPEEDUP times faster here, which keeps their order.
import "./dom.ts";

const { MESSAGE_PREFIX } = await import("../../core/helper.ts");

const INIT_REQUEST_MESSAGE = "singlefile.frameTree.initRequest";
const TIMER_SPEEDUP = 50;
// how long a capture may take before it counts as never settling: with the speedup, the wait for an
// announced frame comes to 240 ms
const SETTLE_TIMEOUT = 2000;

type SimulatedWindow = {
	name: string,
	// what the module registered for "message" when it was evaluated for this window
	onMessage?: (event: any) => void,
	// every message the window received, parsed
	received: any[],
	// the window as the other windows see it
	view: any
};

const nativeSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((callback, delay = 0, ...args) => nativeSetTimeout(callback, delay / TIMER_SPEEDUP, ...args)) as any;
// the serializer tells the elements of a document by the classes of its window; a frame stops
// loading when it is asked
const { HTMLElement, SVGElement } = parse("").defaultView;
Object.assign(globalThis, { HTMLElement, SVGElement, stop() { } });

// the window whose script is running, and so the source of the messages posted meanwhile
let current: SimulatedWindow;
let failed = false;
const unhandledRejections = [];

// an unhandled rejection stops the Deno process rather than failing a check, so it is recorded instead
globalThis.addEventListener("unhandledrejection", event => {
	event.preventDefault();
	unhandledRejections.push(event.reason);
});

// The top window holds a frame of another origin, which holds one of a third. The acknowledgement of
// the deepest frame reaches its parent, but its answer is lost on the way to the top window. Before
// the fix getAsync stayed pending; with it the frame is taken as empty once the time for its answer
// is up.
{
	const topWindow = createWindow("top"), frame = createWindow("frame"), nested = createWindow("nested");
	const topDocument = parse("<p>top</p><iframe></iframe>");
	const frameDocument = parse("<p>frame</p><iframe></iframe>");
	attach(topDocument.querySelector("iframe"), frame);
	attach(frameDocument.querySelector("iframe"), nested);
	const frameTree = await evaluateFrameTree(topWindow, topDocument, globalThis);
	// the top window answers itself through top.singlefile, which the bundled library defines
	globalThis.singlefile = { processors: { frameTree } };
	await evaluateFrameTree(frame, frameDocument, topWindow.view);
	// the view of the top window from the deepest frame drops whatever is posted to it
	await evaluateFrameTree(nested, parse("<p>nested</p>"), { postMessage() { }, stop() { } });
	const started = Date.now();
	const { outcome, value } = await settle(run(topWindow, () => frameTree.getAsync({})));
	check("a nested frame whose answer is lost does not keep the capture waiting", outcome, "resolved");
	// (2 s + 10 s) / TIMER_SPEEDUP = 240 ms; the request timeout of its parent, which the
	// acknowledgement cleared, would have come at 40 ms
	check("and is given up at the deadline for an announced frame", Date.now() - started >= 200, true);
	check("and the frames are the nested one, empty, then its parent", summarize(value), "0.0.0:empty 0.0:content");
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

// The top window holds a frame of its own origin, which holds one of another. The top window walks
// the document of the first frame and asks the frame in it, and the first frame, once asked, asks it
// again. It answers once.
{
	const topWindow = createWindow("top2"), frame = createWindow("frame2"), nested = createWindow("nested2");
	const topDocument = parse("<p>top</p><iframe></iframe>");
	const frameDocument = parse("<p>frame</p><iframe></iframe>");
	attach(topDocument.querySelector("iframe"), frame, frameDocument);
	attach(frameDocument.querySelector("iframe"), nested);
	const frameTree = await evaluateFrameTree(topWindow, topDocument, globalThis);
	globalThis.singlefile = { processors: { frameTree } };
	// a frame of the top window's origin answers it through top.singlefile, as the top window does
	await evaluateFrameTree(frame, frameDocument, viewOf(topWindow, { singlefile: globalThis.singlefile }));
	await evaluateFrameTree(nested, parse("<p>nested</p>"), topWindow.view);
	const { outcome, value } = await settle(run(topWindow, () => frameTree.getAsync({})));
	const requests = nested.received.filter(message => message.method == INIT_REQUEST_MESSAGE).length;
	const answers = topWindow.received.filter(message => message.frames && message.frames.some(frame => frame.windowId == "0.0.0" && frame.content)).length;
	check("a frame inside a frame of the top window's origin is asked by the walk and by its parent", requests, 2);
	check("and answers once", answers, 1);
	check("and the capture resolves", outcome, "resolved");
	check("with the content of both frames", summarize(value), "0.0.0:content 0.0:content");
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

// The same with no script in the frame of the top window's origin, as happens to an about:blank frame
// under CDP injection: the request of the walk is the only one the nested frame gets, and it is
// captured all the same.
{
	const topWindow = createWindow("top3"), frame = createWindow("frame3"), nested = createWindow("nested3");
	const topDocument = parse("<p>top</p><iframe></iframe>");
	const frameDocument = parse("<p>frame</p><iframe></iframe>");
	attach(topDocument.querySelector("iframe"), frame, frameDocument);
	attach(frameDocument.querySelector("iframe"), nested);
	const frameTree = await evaluateFrameTree(topWindow, topDocument, globalThis);
	globalThis.singlefile = { processors: { frameTree } };
	await evaluateFrameTree(nested, parse("<p>nested</p>"), topWindow.view);
	const { value } = await settle(run(topWindow, () => frameTree.getAsync({})));
	check("a frame inside a frame of the top window's origin that has no script is captured", summarize(value), "0.0.0:content 0.0:content");
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

// The options of a capture reach a frame of another origin in a message any script of that frame can
// read: they are cut down to those a frame reads, and the credentials among the extension's settings
// are not one of them.
{
	const topWindow = createWindow("top4"), frame = createWindow("frame4");
	const topDocument = parse("<p>top</p><iframe></iframe>");
	attach(topDocument.querySelector("iframe"), frame);
	const frameTree = await evaluateFrameTree(topWindow, topDocument, globalThis);
	globalThis.singlefile = { processors: { frameTree } };
	await evaluateFrameTree(frame, parse("<p>frame</p>"), topWindow.view);
	const { value } = await settle(run(topWindow, () => frameTree.getAsync({ blockVideos: true, password: "secret", webDAVPassword: "secret" })));
	const request = frame.received.find(message => message.method == INIT_REQUEST_MESSAGE);
	check("a frame of another origin is sent the options a frame reads", JSON.stringify(request.options), "{\"blockVideos\":true}");
	check("and is captured", summarize(value), "0.0:content");
}

// In the extension, where a frame can message the background, the request carries no options at all:
// the frame asks for them by runtime.sendMessage, which the background relays to the top window. An
// extension page that bundles the module, such as the editor, is a top window too: it hears the
// message first, and holds no session to answer it from.
{
	const topWindow = createWindow("top5"), frame = createWindow("frame5"), extensionPage = createWindow("extension-page5");
	const topDocument = parse("<p>top</p><iframe></iframe>");
	attach(topDocument.querySelector("iframe"), frame);
	const relayed: { message: any, response: any }[] = [];
	const listeners: ((message: any) => Promise<any> | undefined)[] = [];
	globalThis.browser = {
		runtime: {
			onMessage: { addListener(listener: (message: any) => Promise<any> | undefined) { listeners.push(listener); } },
			// every listener hears the message, and the first to answer is heard back
			async sendMessage(message: any): Promise<any> {
				const responses = listeners.map(listener => run(topWindow, () => listener(JSON.parse(JSON.stringify(message)))));
				const response = await responses.find(answer => answer !== undefined);
				relayed.push({ message, response });
				return response;
			}
		}
	};
	await evaluateFrameTree(extensionPage, parse("<p>extension page</p>"), globalThis);
	let value;
	try {
		const frameTree = await evaluateFrameTree(topWindow, topDocument, globalThis);
		globalThis.singlefile = { processors: { frameTree } };
		await evaluateFrameTree(frame, parse("<p>frame</p>"), topWindow.view);
		({ value } = await settle(run(topWindow, () => frameTree.getAsync({ blockVideos: true, password: "secret" }))));
	} finally {
		delete globalThis.browser;
	}
	const request = frame.received.find(message => message.method == INIT_REQUEST_MESSAGE);
	const optionsRequests = relayed.filter(({ message }) => message.method == "singlefile.frameTree.getOptions");
	check("with runtime messaging, the request of a frame carries no options", "options" in request, false);
	check("the frame asks the top window for them once", optionsRequests.length, 1);
	check("and gets the options a frame reads", JSON.stringify(optionsRequests[0] && optionsRequests[0].response), "{\"options\":{\"blockVideos\":true}}");
	check("and is captured", summarize(value), "0.0:content");
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

// A background that relays no request for the options, as SingleFile did before upstream's 3304a998,
// leaves the frame with none: it answers at once as an empty frame, rather than the top window
// waiting for it until the deadline of an announced frame.
{
	const topWindow = createWindow("top6"), frame = createWindow("frame6");
	const topDocument = parse("<p>top</p><iframe></iframe>");
	attach(topDocument.querySelector("iframe"), frame);
	let topListener: (message: any) => Promise<any> | undefined;
	globalThis.browser = {
		runtime: {
			onMessage: { addListener(listener: (message: any) => Promise<any> | undefined) { topListener = listener; } },
			// the answers of the frames are relayed, the request for the options is not
			async sendMessage(message: any): Promise<any> {
				return message.method == "singlefile.frameTree.getOptions" ? undefined : run(topWindow, () => topListener(JSON.parse(JSON.stringify(message))));
			}
		}
	};
	let value, elapsed;
	try {
		const frameTree = await evaluateFrameTree(topWindow, topDocument, globalThis);
		globalThis.singlefile = { processors: { frameTree } };
		await evaluateFrameTree(frame, parse("<p>frame</p>"), topWindow.view);
		const started = Date.now();
		({ value } = await settle(run(topWindow, () => frameTree.getAsync({ blockVideos: true }))));
		elapsed = Date.now() - started;
	} finally {
		delete globalThis.browser;
	}
	check("a frame that gets no options is taken as empty", summarize(value), "0.0:empty");
	// the deadline of an announced frame comes at 240 ms
	check("at once", elapsed < 200, true);
	check("and no rejection goes unhandled", unhandledRejections.length, 0);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
Deno.exit(0);

function parse(html: string): Document {
	return new globalThis.DOMParser().parseFromString(html, "text/html");
}

/**
 * @param name tells the evaluations of the module apart, and the windows in the output
 * @returns a window with no script yet
 */
function createWindow(name: string): SimulatedWindow {
	const win: SimulatedWindow = { name, received: [], view: null };
	win.view = viewOf(win);
	return win;
}

/**
 * @param win the window seen
 * @param properties what the viewer may read on it besides postMessage and stop
 * @returns the window as another window sees it: a message posted to it is delivered in a later
 *   task, from the window whose script posted it
 */
function viewOf(win: SimulatedWindow, properties: object = {}): any {
	return {
		postMessage(data: string, _targetOrigin: string, ports: MessagePort[] = []): void {
			const source = current && current.view;
			nativeSetTimeout(() => deliver(win, { data, source, ports }), 0);
		},
		stop(): void { },
		...properties
	};
}

function deliver(win: SimulatedWindow, event: any): void {
	win.received.push(JSON.parse(event.data.substring(MESSAGE_PREFIX.length)));
	// an answer sent behind a channel is recorded too, once the receiver opens the port
	event.ports.forEach((port: MessagePort) => port.addEventListener("message", portEvent => win.received.push(portEvent.data)));
	// a window without the script hears nothing
	if (win.onMessage) {
		run(win, () => win.onMessage({ ...event, preventDefault() { }, stopPropagation() { } }));
	}
}

/**
 * Runs fn as the script of win, so that the messages it posts come from win.
 */
function run<T>(win: SimulatedWindow, fn: () => T): T {
	const previous = current;
	current = win;
	try {
		return fn();
	} finally {
		current = previous;
	}
}

/**
 * Shows a window in a frame element.
 * @param frameElement the element, in the document of the parent window
 * @param win the window shown
 * @param document the document of win when the parent may reach it, as with a frame of its origin,
 *   whose window the parent then reads as it serializes the document
 */
function attach(frameElement: Element, win: SimulatedWindow, document: Document = null): void {
	const view = document ? viewOf(win, { HTMLElement, SVGElement }) : win.view;
	Object.defineProperty(frameElement, "contentWindow", { value: view });
	Object.defineProperty(frameElement, "contentDocument", { value: document });
}

/**
 * Evaluates the frame tree as the script of win.
 * @param win the window, which gets the listener the module adds for "message"
 * @param document the document of the window
 * @param top the view the window has of the top window, or globalThis for the top window itself,
 *   which the module takes itself for when window is top
 * @returns the module
 */
async function evaluateFrameTree(win: SimulatedWindow, document: Document, top: any): Promise<any> {
	const addEventListener = globalThis.addEventListener;
	globalThis.addEventListener = ((type: string, listener: any, options: any) => {
		if (type == "message") {
			win.onMessage = listener;
		} else {
			addEventListener.call(globalThis, type, listener, options);
		}
	}) as any;
	// the module keeps its sessions, and the sessions it answered, on the global: one set per window
	// here, where the copies the extension evaluates in one window would share them
	Object.assign(globalThis, { document, top, sessions: new Map(), _singleFile_answeredSessions: new Set() });
	try {
		return await import(new URL(`../../processors/frame-tree/content/content-frame-tree.ts?${win.name}`, import.meta.url).href);
	} finally {
		globalThis.addEventListener = addEventListener;
	}
}

/**
 * @param promise the capture
 * @returns how it settled within SETTLE_TIMEOUT ("pending" if it did not), and the value or error
 */
async function settle(promise: Promise<any>): Promise<{ outcome: string, value?: any }> {
	let timeoutId;
	const result = await Promise.race([
		promise.then(value => ({ outcome: "resolved", value }), error => ({ outcome: "rejected", value: error })),
		new Promise<{ outcome: string }>(resolve => timeoutId = nativeSetTimeout(() => resolve({ outcome: "pending" }), SETTLE_TIMEOUT))
	]);
	clearTimeout(timeoutId);
	// an unhandled rejection is reported once the loop has turned, so the checks wait for one turn
	await new Promise(resolve => nativeSetTimeout(resolve, 0));
	return result;
}

/**
 * @param frames what getAsync resolved with, if it did
 * @returns each frame's windowId and whether it has content, in the order given
 */
function summarize(frames: any[]): string {
	return frames && frames.map(frame => frame.windowId + (frame.content ? ":content" : ":empty")).join(" ");
}

function check<T>(label: string, actual: T, expected: T): void {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${String(actual)}${ok ? "" : " (expected " + String(expected) + ")"}`);
	failed ||= !ok;
}

// Types shared by core modules.
import type * as cssTree from "../vendor/css-tree.js";
import type { ProgressEvent, Runner } from "./index.ts";
import type { Brotli } from "../modules/font-glyphs-minifier.ts";

// A css-tree node whose block and children can be read without narrowing its type.
export type CssNodeProbe = cssTree.CssNode & { block?: cssTree.Block | null; children?: cssTree.List<cssTree.CssNode> | null };

// A stylesheet's parsed content, media, scope, and `@import` conditions.
export interface StylesheetInfo {
	stylesheet?: cssTree.StyleSheet;
	mediaText?: string;
	scoped?: boolean;
	scope?: Element;
	url?: string;
	layerName?: string;
	supportsCondition?: string;
}

// An `@import` reference used as a stylesheet map key.
export interface ImportKey {
	urlNode: cssTree.Url | cssTree.StringNode;
	importNode: cssTree.Atrule;
	importParent: cssTree.StyleSheet;
	importDeclaresLayer: boolean;
}

// Stylesheet map keys: style/link elements, element wrappers or @import references.
// Absent fields let callers distinguish variants by urlNode, element and nodeType.
export type StylesheetKey =
	| (Element & { element?: undefined; urlNode?: undefined })
	| { element: Element; urlNode?: undefined; nodeType?: undefined }
	| (ImportKey & { element?: undefined; nodeType?: undefined });

export type Stylesheets = Map<StylesheetKey, StylesheetInfo>;

// Font properties read from a computed style; a list without the stretch skips the stretch match.
export type UsedFont = [family: string, weight: string, style: string, variant: string, stretch?: string];

// The code points drawn with one family and style, as inclusive ranges; unknown is 1 when some of
// the text could not be read.
export type UsedFontCharactersData = [family: string, style: string, ranges: [number, number][], unknown: 0 | 1];

// An archive file, named as referenced in saved content.
export interface Resource {
	name: string;
	content?: Uint8Array | string;
	extension?: string;
	contentType?: string;
	url?: string;
}

// A resource fetched as bytes: an image or a font.
export interface BinaryResource extends Resource {
	content: Uint8Array;
}

// An archive stylesheet, serialized after all stylesheets are finalized.
export interface StylesheetResource extends Resource {
	content?: string;
	stylesheet?: cssTree.StyleSheet | null;
	urlNode?: cssTree.Url | cssTree.StringNode;
}

// An archived frame document and its resources.
export interface FrameResource extends Resource {
	content: string;
	resources: ResourceLists;
	title: string;
}

export interface WorkletResource extends Resource {
	workletOptions: unknown;
}

// Archive fonts are files; inline fonts map each url() node to its source URLs.
export type ArchiveFonts = Map<number, BinaryResource>;
export type InlineFonts = Map<cssTree.Url, string[]>;

// Resource maps keyed by index or frame window ID, an SVG fragment's image by its index and hash;
// TFonts selects the mode's font map.
export interface Resources<TFonts = ArchiveFonts | InlineFonts> {
	fonts: TFonts;
	worklets: Map<number, WorkletResource>;
	stylesheets: Map<number, StylesheetResource>;
	scripts: Map<number, Resource>;
	images: Map<number | string, BinaryResource>;
	frames: Map<string, FrameResource>;
}

// Archive files grouped by resource type for page data.
export type ResourceLists = Record<string, Resource[]>;

// Archive metadata and resource lists added to page data.
export interface AdditionalPageData {
	doctype?: string;
	resources?: ResourceLists;
	viewport?: string;
}

// Transfer sizes of a resource or navigation, from the Resource Timing API.
export interface ManifestTiming {
	transferSize: number;
	encodedBodySize: number;
	decodedBodySize: number;
	nextHopProtocol: string;
	status?: number;
}

// Document navigation details from the Navigation Timing API.
export interface ManifestNavigation extends ManifestTiming {
	type: NavigationTimingType;
	redirectCount: number;
}

// The browser and viewport that rendered the page.
export interface ManifestEnvironment {
	userAgent: string;
	viewport: { width: number; height: number; devicePixelRatio: number };
	media: { prefersColorScheme: "dark" | "light"; prefersReducedMotion: "reduce" | "no-preference" };
}

// Live document metadata for the capture manifest.
export interface ManifestData {
	url: string;
	timings: Record<string, ManifestTiming>;
	lastModified?: string;
	timeOrigin?: string;
	navigation?: ManifestNavigation;
	environment?: ManifestEnvironment;
}

// A resource fetch and its outcome, recorded in the manifest.
export interface ManifestEntry {
	url: string;
	role: string;
	outcome: "embedded" | "failed" | "blocked" | "rejected" | "oversized";
	fetchedBy?: "page" | "frame";
	finalUrl?: string;
	status?: number;
	headers?: Record<string, string>;
	contentType?: string;
	charset?: string;
	size?: number;
	sha256?: string;
	error?: string;
	references?: number;
	timing?: ManifestTiming;
}

// How many resources of the page and its frames the capture fetched, by what became of them.
export type ResourceCounts = Record<ManifestEntry["outcome"], number>;

// A captured document in the manifest: the top document or a frame named by its window ID.
export interface ManifestFrame {
	id: string;
	parent: string | null;
	url: string;
	resources: ManifestEntry[];
	lastModified?: string;
	navigation?: ManifestNavigation;
}

// Capture metadata; frame manifests contain only the frames list.
export interface Manifest {
	subject?: { url: string; finalUrl: string; title: string };
	time?: { captureStarted: string; captureEnded: string; loaded?: string };
	options?: Record<string, boolean | number | string>;
	frames: ManifestFrame[];
	environment?: ManifestEnvironment;
	output?: { filename: string; mimeType: string; size: number; sha256: string };
}

// Canvas PNG data, or a blank flag for a background image alone; neither if tainted.
export interface CanvasInfo {
	backgroundColor?: string;
	dataURI?: string;
	blank?: boolean;
}

// Displayed image source and size, and the image removeAlternativeImages keeps.
export interface ImageInfo {
	currentSrc: string;
	kept?: KeptImage;
	size?: { pxWidth: number; pxHeight: number };
	// the data-src preProcessPage promoted to src of an image a lazy loader never loaded
	src?: string;
	// complete, with a source, and no natural size: the page shows it broken
	broken?: boolean;
	// the size of the loaded image, which an image the capture could not save keeps
	naturalSize?: { width: number; height: number };
}

// The one image removeAlternativeImages leaves an img: of the source set the browser displayed
// the img from, the candidate with the largest descriptor, its URL resolved, with the sizes a
// width descriptor is read against. When the set is a <source> with a width or a height, the
// browser takes the img's dimensions from it rather than from the img's own attributes.
export interface KeptImage {
	url: string;
	w?: number;
	d?: number;
	sizes?: string;
	source?: { width: string; height: string };
}

// Video state used to generate a poster of the current frame.
export interface VideoInfo {
	blockLevel: boolean;
	// how far the video is from where a link inserted before it, positioned absolutely, would be,
	// with blockVideos
	linkOffset?: { top: number; left: number };
	src: string;
	size: { pxWidth: number; pxHeight: number; videoWidth: number; videoHeight: number };
	currentTime: number;
}

// Shadow root markup and options for restoring it, filled in after its subtree is walked.
export interface ShadowRootInfo {
	content?: string;
	mode?: ShadowRootMode;
	delegatesFocus?: boolean;
	clonable?: boolean;
	serializable?: boolean;
	slotAssignment?: SlotAssignmentMode;
	// what the page gave each sheet's replace() or replaceSync(), so not always a string
	adoptedStyleSheets?: unknown[];
}

// FontFace API source and descriptors, keyed by CSS property name.
export type FontFaceData = Record<string, string>;

// A paint worklet module the page added.
export interface WorkletData {
	moduleURL: string;
	options: unknown;
}

// Live document state for capture; element data is indexed by marker attributes.
export interface DocData {
	canvases: CanvasInfo[];
	fonts: FontFaceData[];
	worklets: WorkletData[];
	stylesheets: string[];
	linkStylesheets: HTMLLinkElement[];
	images: ImageInfo[];
	posters: string[];
	videos: VideoInfo[];
	usedFonts: UsedFont[];
	usedFontsCharacters: UsedFontCharactersData[];
	shadowRoots: ShadowRootInfo[];
	referrer: string;
	markedElements: Element[];
	invalidElements: Map<Element, Element>;
	scrollPosition: { x: number; y: number };
	adoptedStyleSheets: string[];
	manifestData?: ManifestData;
}

// Serialized frame content and document state, or only windowId and processed if inaccessible.
export interface FrameData extends Partial<Omit<DocData, "linkStylesheets" | "referrer" | "markedElements" | "invalidElements">> {
	windowId: string;
	processed?: boolean;
	content?: string;
	baseURI?: string;
	url?: string;
	title?: string;
	scrolling?: string;
	requestedFrame?: boolean;
	runner?: Runner;
	frameElement?: Element;
}

// Captured page content and metadata for saving it.
export interface PageData extends AdditionalPageData {
	title: string;
	filename: string;
	mimeType: string;
	content: string;
	comment?: string;
	stats?: Record<string, Record<string, number>>;
	hash?: string;
	manifest?: Manifest;
	links?: string[];
}

// Page data with compressed archive bytes as content.
export interface CompressedPageData extends Omit<PageData, "content"> {
	content: number[];
}

// ---- The options bag

// User settings the core reads: the extension's configuration (DEFAULT_CONFIG in SingleFile's
// core/bg/config.js) and single-file-cli's options. All optional, since the core applies no defaults.
export interface Config {
	acceptHeaders?: Record<string, string>;
	addProof?: boolean;
	animateInfobar?: boolean;
	// the page is saved as it is printed; hidden elements are then kept
	applyPrintStylesheets?: boolean;
	autoSaveExternalSave?: boolean;
	backgroundSave?: boolean;
	// the block settings of the media types are also read as "block" + the resource type + "s"
	blockAudios?: boolean;
	blockFonts?: boolean;
	blockImages?: boolean;
	blockMixedContent?: boolean;
	blockModels?: boolean;
	blockScripts?: boolean;
	blockStylesheets?: boolean;
	blockVideos?: boolean;
	compressContent?: boolean;
	compressHTML?: boolean;
	createRootDirectory?: boolean;
	customStylesheet?: string;
	declareAppendedData?: boolean;
	disableCompression?: boolean;
	displayInfobar?: boolean;
	displayStats?: boolean;
	embeddedScript?: string;
	extractDataFromPage?: boolean;
	filenameMaxLength?: number;
	filenameMaxLengthUnit?: string;
	filenameReplacedCharacters?: string[];
	filenameReplacementCharacter?: string;
	filenameReplacementCharacters?: string[];
	filenameTemplate?: string;
	groupDuplicateStylesheets?: boolean;
	imageQuality?: number | string;
	imageReductionFactor?: number;
	includeBOM?: boolean;
	includeInfobar?: boolean;
	infobarPositionAbsolute?: boolean;
	infobarPositionBottom?: string;
	infobarPositionLeft?: string;
	infobarPositionRight?: string;
	infobarPositionTop?: string;
	infobarTemplate?: string;
	insertCanonicalLink?: boolean;
	insertMetaCSP?: boolean;
	insertMetaNoIndex?: boolean;
	insertSingleFileComment?: boolean;
	insertTextBody?: boolean;
	keepPrintStyleSheets?: boolean;
	// with blockImages, an image is written with its absolute http(s) URL rather than emptied
	linkBlockedImages?: boolean;
	loadDeferredContent?: boolean;
	loadDeferredContentBeforeFrames?: boolean;
	loadDeferredContentBlockCookies?: boolean;
	loadDeferredContentBlockStorage?: boolean;
	loadDeferredContentDispatchScrollEvent?: boolean;
	loadDeferredContentKeepEmulatedScreenSize?: boolean;
	loadDeferredContentKeepZoomLevel?: boolean;
	loadDeferredContentMaxIdleTime?: number;
	loadDeferredContentMinZoomFactor?: number;
	manifest?: boolean;
	maxAppendedDataLength?: number;
	// at most this many requests of a batch to one host at a time, 6 when undefined and no limit at 0
	maxParallelRequestsPerHost?: number;
	maxResourceSize?: number;
	maxResourceSizeEnabled?: boolean;
	moveStylesInHead?: boolean;
	networkTimeout?: number;
	openEditor?: boolean;
	openInfobar?: boolean;
	passReferrerOnError?: boolean;
	password?: string;
	preventAppendedData?: boolean;
	readMaffMetadata?: boolean;
	removeAlternativeFonts?: boolean;
	removeAlternativeImages?: boolean;
	removeAlternativeMedias?: boolean;
	removeDarkReader?: boolean;
	removedElementsSelector?: string;
	removeFrames?: boolean;
	removeHiddenElements?: boolean;
	removeLinkQueryStrings?: boolean;
	removeNoScriptTags?: boolean;
	removeSavedDate?: boolean;
	removeUnusedFonts?: boolean;
	removeUnusedGlyphs?: boolean;
	removeUnusedStyles?: boolean;
	replaceEmojisInFilename?: boolean;
	resolveFragmentIdentifierURLs?: boolean;
	resolveLinks?: boolean;
	retrieveLinks?: boolean;
	saveFavicon?: boolean;
	saveFilenameTemplateData?: boolean;
	saveOriginalURLs?: boolean;
	saveRawPage?: boolean;
	selectedElementsSelector?: string;
	selfExtractingArchive?: boolean;
	useLegacyCommentHeader?: boolean;
	userScriptEnabled?: boolean;
	woleetKey?: string;
	_migratedTemplateFormat?: boolean;
}

// Metadata of the captured document, for the filename and infobar templates.
export interface PageInfo {
	description: string;
	lang: string;
	author: string;
	creator: string;
	publisher: string;
	heading: string;
}

// A resource the editor changed, served from here instead of being fetched.
export interface UpdatedResource {
	type: string;
	content: string;
	retrieved?: boolean;
}

// The stylesheet an archived resource was referenced from and that sheet's referrer policy.
export interface StylesheetReferrer {
	stylesheetURL?: string;
	stylesheetReferrerPolicy?: string;
}

// One of the duplicated <style> elements of the page and their shared content, grouped so that
// the archive stores it once.
export interface InlineStylesheet {
	styleElement: HTMLStyleElement;
	content: string;
}

// Frames in deepest-first order, with the ID of the traversal session for cleanup.
export type FrameTree = FrameData[] & { sessionId?: string };

// What a capture carries besides its settings: what the embedder (the extension, the CLI or the
// frame tree) set before the capture, then what preProcessDoc found and the core's working state.
export interface CaptureContext extends Partial<Omit<DocData, "markedElements" | "invalidElements">> {
	// set by the embedder
	doc?: Document;
	win?: Window & typeof globalThis;
	url?: string;
	content?: string;
	frames?: FrameTree;
	onprogress?: (event: ProgressEvent) => Promise<void> | void;
	visitDate?: Date;
	selected?: boolean;
	embeddedImage?: Uint8Array;
	embeddedPdf?: Uint8Array;
	updatedResources?: Record<string, UpdatedResource>;
	zipScript?: string;
	// the path of zip.js's worker in the extension, /lib/single-file-z-worker.js when undefined
	zipWorkerURI?: string;
	tabId?: number;
	tabIndex?: number;
	taskId?: number;
	frameId?: number;
	extensionScriptFiles?: string[];
	bookmarkFolders?: string[];
	originalUrl?: string;
	profileName?: string;
	// who calls core, as {singlefile-name} and {singlefile-version} give it
	applicationName?: string;
	applicationVersion?: string;
	// the commits the application and the core were built from, which the header of the page gives
	applicationCommit?: string;
	coreCommit?: string;
	// the page saved is a frame of the page the user was on
	requestedFrame?: boolean;
	keepFilename?: boolean;
	infobarContent?: string;
	// no setting of the extension's: removeUnusedStyles then keeps the custom properties nothing reads,
	// which the strict runs of the cascade harness compare like any other property
	keepUnusedCustomProperties?: boolean;
	// set by the core
	browser?: string;
	viewport?: string;
	windowId?: string;
	baseURI?: string;
	resourceReferrer?: string;
	rootDocument?: boolean;
	omitReferrerInTemplateData?: boolean;
	fontTests?: Map<string, boolean>;
	stylesheetReferrers?: Map<string, StylesheetReferrer>;
	generatedDataURIs?: Set<string>;
	manifestEntries?: ManifestEntry[];
	resourceCounts?: ResourceCounts;
	inlineStylesheets?: Map<number, InlineStylesheet>;
	inlineStylesheetsRefs?: Map<Element, number>;
	scrolling?: string;
	charset?: string;
	saveDate?: Date;
	saveUrl?: string;
	title?: string;
	info?: PageInfo;
}

// The object a capture runs with: its settings and its context, all on one bag.
export type CaptureOptions = Config & CaptureContext;

// A fetch of one resource, as the embedder provides it; the frame variant fetches from inside the
// frame named by frameId.
export type ResourceFetch = (url: string, init: ResourceFetchInit) => Promise<ResourceResponse>;

// What a capture asks of a fetch: the referrer and its policy, the stylesheet that referenced the
// resource, the Accept header for its type and, for a frame fetch, the frame to fetch from.
export interface ResourceFetchInit {
	frameId?: number | string;
	referrer?: string;
	referrerPolicy?: ReferrerPolicy;
	stylesheetURL?: string;
	stylesheetReferrerPolicy?: string;
	headers: { accept: string };
	// "reload" when a server error is asked for again, past the HTTP cache
	cache?: RequestCache;
}

// The part of a Response the capture reads; a frame fetch rebuilds it from a message. The headers
// need only get(), and the buffer may come without a promise.
export interface ResourceResponse {
	url?: string;
	status?: number;
	headers?: Pick<Headers, "get">;
	arrayBuffer(): ArrayBuffer | Promise<ArrayBuffer>;
}

// How util.getInstance reaches the network; both default to globalThis.fetch.
export interface UtilOptions {
	fetch?: ResourceFetch;
	frameFetch?: ResourceFetch;
	// for the woff2 fonts removeUnusedGlyphs subsets, where the browser's streams lack the format
	brotli?: Brotli;
}

// How util.getContent fetches one resource and shapes its content: as bytes, or inline as text or
// a data URI; the frame id names the frame to fetch from, the capture's or the extension's.
export interface ContentFetchOptions {
	asBinary?: boolean;
	inline?: boolean;
	expectedType?: string;
	contentType?: string;
	charset?: string;
	maxResourceSize?: number;
	maxResourceSizeEnabled?: boolean;
	frameId?: number | string;
	resourceReferrer?: string;
	referrerPolicy?: ReferrerPolicy;
	stylesheetURL?: string;
	stylesheetReferrerPolicy?: string;
	validateTextContentType?: boolean;
	baseURI?: string;
	blockMixedContent?: boolean;
	acceptHeaders?: Record<string, string>;
	networkTimeout?: number;
	manifestEntries?: ManifestEntry[];
	resourceCounts?: ResourceCounts;
}

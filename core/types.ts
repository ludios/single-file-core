// Model-output: Claude Fable 5.1
// Model-output: ChatGPT 6 Astra
// Types shared by core modules.
import type * as cssTree from "../vendor/css-tree.js";
import type { Runner } from "./index.ts";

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

// Font properties read from a computed style.
export type UsedFont = [family: string, weight: string, style: string, variant: string, stretch: string];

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

// Resource maps keyed by index or frame window ID; TFonts selects the mode's font map.
export interface Resources<TFonts = ArchiveFonts | InlineFonts> {
	fonts: TFonts;
	worklets: Map<number, WorkletResource>;
	stylesheets: Map<number, StylesheetResource>;
	scripts: Map<number, Resource>;
	images: Map<number, BinaryResource>;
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

// The document navigation's timing, with how it was reached.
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

// What preProcessDoc reads from the live document for the manifest.
export interface ManifestData {
	url: string;
	timings: Record<string, ManifestTiming>;
	lastModified?: string;
	timeOrigin?: string;
	navigation?: ManifestNavigation;
	environment?: ManifestEnvironment;
}

// A resource fetch recorded in the manifest, keyed by its final outcome.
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

// A captured document in the manifest: the top document or a frame named by its window ID.
export interface ManifestFrame {
	id: string;
	parent: string | null;
	url: string;
	resources: ManifestEntry[];
	lastModified?: string;
	navigation?: ManifestNavigation;
}

// The capture manifest; a frame's holds only its frames, the top document's the rest.
export interface Manifest {
	subject?: { url: string; finalUrl: string; title: string };
	time?: { captureStarted: string; captureEnded: string; loaded?: string };
	options?: Record<string, boolean | number | string>;
	frames: ManifestFrame[];
	environment?: ManifestEnvironment;
	output?: { filename: string; mimeType: string; size: number; sha256: string };
}

// A canvas as a PNG data URI; blank when it shows only its background image; neither when tainted.
export interface CanvasInfo {
	backgroundColor?: string;
	dataURI?: string;
	blank?: boolean;
}

// An image's source as displayed and its rendered size, with the size declared on the <source>
// that was picked, when one was.
export interface ImageInfo {
	currentSrc: string;
	sourceSize?: { width: string; height: string };
	size?: { pxWidth: number; pxHeight: number };
}

// A video's source and the moment it shows, for a poster drawn from it.
export interface VideoInfo {
	positionParent: string;
	src: string;
	size: { pxWidth: number; pxHeight: number; videoWidth: number; videoHeight: number };
	currentTime: number;
}

// A shadow root's markup and the options to declare it with, filled in once its tree is walked,
// so that the roots inside it are numbered after it.
export interface ShadowRootInfo {
	content?: string;
	mode?: ShadowRootMode;
	delegatesFocus?: boolean;
	clonable?: boolean;
	serializable?: boolean;
	slotAssignment?: SlotAssignmentMode;
	adoptedStyleSheets?: string[];
}

// A font the page built with the FontFace API: its descriptors by CSS name, and its src.
export type FontFaceData = Record<string, string>;

// A paint worklet module the page added.
export interface WorkletData {
	moduleURL: string;
	options: unknown;
}

// What preProcessDoc records about a live document, indexed by the attributes it marks the
// elements with.
export interface DocData {
	canvases: CanvasInfo[];
	fonts: FontFaceData[];
	worklets: WorkletData[];
	stylesheets: string[];
	linkStylesheets: Element[];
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

// A frame as the frame tree reports it: its serialized document with what preProcessDoc recorded,
// or `processed` alone when the document was out of reach. The Processor adds the Runner that
// captures it.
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

// What a capture produces: the serialized page, how to save it, and what the options asked to
// record about it.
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

// A capture compressed by getPageData: the page data with the archive's bytes for content.
export interface CompressedPageData extends Omit<PageData, "content"> {
	content: number[];
}

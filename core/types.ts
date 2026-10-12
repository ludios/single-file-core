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
}

// The one image removeAlternativeImages leaves an img: of the source set the browser displayed
// the img from, the candidate with the largest descriptor, its URL resolved, with the sizes a
// width descriptor is read against, and the width and height of the <source> the set came from.
export interface KeptImage {
	url: string;
	w?: number;
	d?: number;
	sizes?: string;
	width?: string;
	height?: string;
}

// Video state used to generate a poster of the current frame.
export interface VideoInfo {
	positionParent: string;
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
	adoptedStyleSheets?: string[];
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

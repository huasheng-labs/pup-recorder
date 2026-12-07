/**
 * One owned audio span at the composition sampleRate, independent of later engine calls.
 */
export interface AudioChunk {
    /**
     * Interleaved f32 samples, frames times channels long.
     */
    data: Float32Array;
    /**
     * First output sample-frame index, independent of channel count.
     */
    from: number;
    /**
     * Number of interleaved sample frames, independent of channel count.
     */
    frames: number;
    /**
     * Number of channels in each interleaved sample frame.
     */
    channels: number;
}

export class Composition implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Authored data; assigning it preserves this instance's identity.
     * # Errors
     * The wrapper is freed.
     */
    get value(): MTComposition;
    /**
     * # Errors
     * The wrapper is freed or the input fails validation.
     */
    set value(value: MTComposition);
    /**
     * What it plays as: the authored value with what probing and placing found filled in where it was silent.
     * # Errors
     * The wrapper is freed or probing fails.
     */
    probe(): Promise<MTComposition>;
}

/**
 * Encodes a renderer into an H.264/AAC MP4 file; bind selects its source and finish seals the output.
 */
export class Encoder implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Binds once to a renderer after setProject; existing outputs remain attached.
     * # Errors
     * Returns an error if the encoder cannot bind its source.
     */
    bind(renderer: Renderer, path: string): Promise<void>;
    /**
     * Lets the renderer's taps go and seals the mp4; the file is whole once this answers.
     * # Errors
     * Returns an error if the encoder cannot finish.
     */
    finish(): Promise<File>;
}

export class Engine implements Disposable {
    free(): void;
    [Symbol.dispose](): void;
    constructor();
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    createProject(): Project;
    /**
     * # Errors
     * The engine is freed or the project cannot be loaded.
     */
    loadProject(source: Source): Promise<Project>;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    createPrefab(): Prefab;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    createComposition(): Composition;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    createTimeline(): Timeline;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    createNode(): Node;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    createSubtitle(): Subtitle;
    /**
     * # Errors
     * The engine is freed.
     */
    createRenderer(): Renderer;
    /**
     * # Errors
     * The engine is freed.
     */
    createEncoder(): Encoder;
    /**
     * # Errors
     * The engine is freed.
     */
    get fonts(): Resource;
    /**
     * # Errors
     * The engine is freed.
     */
    get fallbackFont(): string | undefined;
    /**
     * # Errors
     * The engine is freed.
     */
    set fallbackFont(value: string | null | undefined);
}

export type Source = Uint8Array | ArrayBuffer | Blob | Response | ReadableStream<Uint8Array> | URL | string;

/** Receives every span `sample` mixes; the chunk's data is copied, so keeping it is safe. */
export type AudioCallback = (chunk: AudioChunk) => void;

/** Takes one log line: `level` 0=error, 1=warn, 2=info, 3=debug; `tag` names the component. */
export type LogSink = (level: number, tag: string, message: string) => void;

/** What a caller does about a failure; cancellation is a `DOMException` named `AbortError` instead. */
export type MightyErrorCode =
    | "NETWORK"
    | "SOURCE_BROKEN"
    | "DECODE"
    | "ENCODE"
    | "UNSUPPORTED"
    | "AUDIO_DEVICE"
    | "GPU"
    | "RESOURCE_EXHAUSTED"
    | "INVALID_ARGUMENT"
    | "FAILED_PRECONDITION"
    | "INTERNAL";

/** Every kernel failure a call throws or rejects with. */
export interface MightyError extends Error {
    code: MightyErrorCode;
    /** Whether asking again may succeed. */
    retryable: boolean;
    /** The wait the server asked for before the next try. */
    retryAfterMs?: number;
}

/** What a host may hand back now or promise to hand back later: every host method takes whichever fits. */
export type PromiseOr<T> = T | Promise<T>;

export interface NodeSource<TFrame = PixelData> {
    /** Whatever you hand back is borrowed for the call: close it yourself once this resolves, the engine copies out. */
    frame(at: Time): PromiseOr<TFrame>;
    /** Interleaved f32, `frames * channels` long, at the ask's own rate and channel count; leave it out when the probe reported no audio. */
    samples?(ask: SampleAsk): PromiseOr<Float32Array>;
    /** Called once the engine is done with this source, before dropping it: release the page, decoder or camera you opened. */
    close?(): PromiseOr<void>;
}

/** A node kind: `probe` answers metadata for probe and plan, `open` hands over a frame per instant. */
export interface NodeProvider<TFrame = PixelData> {
    probe(spec: MTCustomNode): PromiseOr<NodeReport>;
    open(spec: MTCustomNode): PromiseOr<NodeSource<TFrame>>;
}

/**
 * An independently editable view; removing it detaches it without destroying its value or identity.
 */
export class Node implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Authored data; assigning it preserves this instance's identity.
     * # Errors
     * The wrapper is freed.
     */
    get value(): MTNode;
    /**
     * Replaces what the document says; identity stays. It may name an unfetched source, landing when reached.
     * # Errors
     * The wrapper is freed or the input fails validation.
     */
    set value(value: MTNode);
    /**
     * # Errors
     * Returns an error if the wrapper is freed or remove fails.
     */
    remove(): void;
    /**
     * The track holding it, or undefined once it has been taken out.
     * # Errors
     * The wrapper is freed or the parent handle cannot be created.
     */
    get parent(): Timeline | undefined;
    /**
     * The identity a `Plan` entry path names.
     * # Errors
     * The wrapper is freed.
     */
    get key(): string;
    /**
     * What it plays as: the authored value with what probing and placing found filled in where it was silent.
     * # Errors
     * The wrapper is freed or probing fails.
     */
    probe(): Promise<MTNode>;
}

/**
 * An owned, tightly packed, top-to-bottom image with straight-alpha color channels.
 */
export interface PixelData {
    /**
     * Image width in pixels.
     */
    width: number;
    /**
     * Image height in pixels.
     */
    height: number;
    /**
     * Pixel channel order; snapshots return rgba8 in sRGB.
     */
    format?: "rgba8" | "bgra8" | "i420";
    /**
     * Owned pixel bytes; independent of later rendering and instance disposal.
     */
    data: Uint8Array;
}

/**
 * A reusable document attached to a project, with its own composition and tracks.
 */
export class Prefab implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Authored data; assigning it preserves this instance's identity.
     * # Errors
     * The instance is freed or its operation fails.
     */
    get value(): MTPrefab;
    /**
     * # Errors
     * The instance is freed or the supplied value fails validation.
     */
    set value(value: MTPrefab);
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get timelines(): Array<Timeline>;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    addTimeline(value: Timeline): void;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    insertTimeline(value: Timeline, at: number): void;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get subtitles(): Array<Subtitle>;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    addSubtitle(value: Subtitle): void;
    /**
     * # Errors
     * A wrapper is freed or the subtitle cannot be attached.
     */
    insertSubtitle(value: Subtitle, at: number): void;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get composition(): Composition;
    /**
     * # Errors
     * The instance is freed or the supplied value fails validation.
     */
    set composition(value: Composition);
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get name(): string | undefined;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get id(): string | undefined;
    /**
     * Takes it out of the project holding it.
     * # Errors
     * Returns an error if the wrapper is freed or remove fails.
     */
    remove(): void;
    /**
     * The project holding it, or undefined once it has been taken out.
     * # Errors
     * The wrapper is freed or the parent handle cannot be created.
     */
    get parent(): Project | undefined;
    /**
     * The prefab document as authored, with what probing and placing found filled in where it was silent.
     * # Errors
     * The wrapper is freed or probing fails.
     */
    probe(): Promise<MTPrefab>;
}

/**
 * An editable `.mt` project with sandboxed assets and independently laid out prefabs.
 */
export class Project implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Authored data; assigning it preserves this instance's identity.
     * # Errors
     * The instance is freed or its operation fails.
     */
    get value(): MTProject;
    /**
     * # Errors
     * The instance is freed or the supplied value fails validation.
     */
    set value(value: MTProject);
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get timelines(): Array<Timeline>;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    addTimeline(value: Timeline): void;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    insertTimeline(value: Timeline, at: number): void;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get subtitles(): Array<Subtitle>;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    addSubtitle(value: Subtitle): void;
    /**
     * # Errors
     * A wrapper is freed or the subtitle cannot be attached.
     */
    insertSubtitle(value: Subtitle, at: number): void;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get composition(): Composition;
    /**
     * # Errors
     * The instance is freed or the supplied value fails validation.
     */
    set composition(value: Composition);
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get name(): string | undefined;
    /**
     * # Errors
     * The instance is freed or its operation fails.
     */
    get id(): string | undefined;
    /**
     * The project's own files. Written here, the document can name them under `@mt/`, and `pack` carries them out.
     * # Errors
     * Returns an error if the project has been freed.
     * # Panics
     * The queued source asset view must remain installed.
     */
    get assets(): Resource;
    /**
     * The documents a `prefab` node may draw; they hold no prefabs, since a prefab is a leaf of the project.
     * # Errors
     * The project is freed or its handles cannot be created.
     */
    get prefabs(): Array<Prefab>;
    /**
     * # Errors
     * Returns an error if the wrapper is freed or add prefab fails.
     */
    addPrefab(value: Prefab): void;
    /**
     * # Errors
     * A wrapper is freed or the prefab cannot be attached.
     */
    insertPrefab(value: Prefab, at: number): void;
    /**
     * The shippable project: a `.mt` with every edit, a File so pages stream or save it with no heap copy.
     * # Errors
     * Returns an error if the project has been freed or cannot be packed.
     */
    pack(): Promise<File>;
    /**
     * A node kind this page implements, in place of the one built in; one kind, one provider, the last one wins.
     * # Errors
     * Returns an error if the provider is invalid or registration fails.
     */
    register(kind: string, implementation: NodeProvider<PixelData>): Promise<void>;
    /**
     * What a renderer bound to this project with `name` plays: the frame grid, then each timeline and node.
     * # Errors
     * The project is freed, probing fails or a frame index exceeds JavaScript precision.
     */
    plan(name?: string | null | undefined): Promise<Plan>;
    /**
     * The project as authored, with what probing and placing found filled in where it was silent.
     * # Errors
     * The project is freed or probing fails.
     */
    probe(): Promise<MTProject>;
}

/**
 * Bind a source and outputs, then drive exact frame indexes.
 */
export class Renderer implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Binds a project; resolves once the new rendering session is ready.
     * # Errors
     * Returns an error if the wrapper is freed or project setup fails.
     */
    setProject(project: Project, name?: string | null | undefined): Promise<void>;
    /**
     * # Errors
     * The renderer is freed or its frame index exceeds JavaScript precision.
     */
    get currentFrame(): number;
    /**
     * The bound device's audio clock in samples at the composition `sampleRate` from `project.probe()`.
     * # Errors
     * The renderer is freed or its sample index exceeds JavaScript precision.
     */
    get currentSample(): number;
    /**
     * # Errors
     * Returns an error if the wrapper is freed or reset fails.
     */
    reset(): Promise<void>;
    /**
     * Draws and delivers one picture; a forward step within a second keeps decoding in sequence.
     * # Errors
     * Returns an error if the wrapper is freed or rendering fails.
     */
    render(index: number): Promise<void>;
    /**
     * Mixes samples `[from, from + count)` into bound audio, waiting while a second is queued; a jump flushes.
     * # Errors
     * Returns an error if the wrapper is freed, `from` is not a safe integer, or sampling fails.
     */
    sample(from: number, count: number): Promise<void>;
    /**
     * Returns independent RGBA pixels without changing playback or delivering to bound outputs.
     * # Errors
     * No project is bound, the frame or size is out of range, or rendering fails.
     */
    snapshot(options: SnapshotOptions): Promise<PixelData>;
    /**
     * # Errors
     * Returns an error if the callback is invalid or the renderer cannot bind audio.
     */
    bindAudio(value: AudioCallback | null | undefined): Promise<void>;
    /**
     * # Errors
     * Returns an error if the surface is invalid or the renderer cannot bind it.
     */
    bindSurface(value: Surface | null | undefined): Promise<void>;
}

/**
 * A filesystem rooted per concern: one handle reaches its own subtree only. IO runs off-thread in promises.
 */
export class Resource implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * The same filesystem one name further down; nothing above the new root is reachable through it.
     * # Errors
     * Returns an error if the wrapper is freed or dir fails.
     */
    dir(name: string): Promise<Resource>;
    /**
     * Every name under this root, relative to it.
     * # Errors
     * Returns an error if the wrapper is freed or list fails.
     */
    list(): Promise<Array<string>>;
    /**
     * A resource path accepted by this host's input and output APIs.
     * # Errors
     * Returns an error if the wrapper is freed or path fails.
     */
    path(path: string): Promise<string>;
    /**
     * The bytes as a File: a Blob a page can slice, stream, fetch or save with nothing copied into the JS heap.
     * # Errors
     * Returns an error if the wrapper is freed or open fails.
     */
    open(path: string): Promise<File>;
    /**
     * Removes the name or subtree; previously returned disk-backed Files may become unreadable.
     * # Errors
     * Returns an error if the wrapper is freed or remove fails.
     */
    remove(path: string): Promise<void>;
    /**
     * Everything knowable about a name without reading it, or undefined when it holds nothing.
     * # Errors
     * Returns an error if the resource is freed or its metadata cannot be read.
     */
    stat(path: string): Promise<Stat | undefined>;
    /**
     * Whole or not at all; writers to one name go in the order they arrived.
     * # Errors
     * Returns an error if the resource is freed or the write fails.
     */
    write(path: string, src: Source): Promise<void>;
}

/**
 * Selects the picture a snapshot composes and the size it is read back at.
 */
export interface SnapshotOptions {
    /**
     * Composition frame to capture.
     */
    frameIndex: number;
    /**
     * Output width and height in pixels, area-averaged from the composition; defaults to the composition size.
     */
    size?: [number, number];
}

/**
 * Metadata a JavaScript host can read without losing integer precision.
 */
export interface Stat {
    kind: "file" | "dir";
    /**
     * File length in bytes; directories report the host filesystem's size.
     */
    size: number;
    /**
     * Modification time in Unix epoch milliseconds; zero when unavailable.
     */
    mtime: number;
}

/**
 * One subtitle track: a file and the style to draw it in, over everything the timelines built.
 */
export class Subtitle implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Authored data; assigning it preserves this instance's identity.
     * # Errors
     * The wrapper is freed.
     */
    get value(): MTSubtitle;
    /**
     * # Errors
     * The wrapper is freed or the input fails validation.
     */
    set value(value: MTSubtitle);
    /**
     * # Errors
     * Returns an error if the wrapper is freed or remove fails.
     */
    remove(): void;
    /**
     * # Errors
     * The wrapper is freed or the parent handle cannot be created.
     */
    get parent(): Project | Prefab | undefined;
    /**
     * The identity a `Plan` entry path names.
     * # Errors
     * The wrapper is freed.
     */
    get key(): string;
}

/**
 * A host-owned presentation target; its native handles must outlive the binding.
 */
export type Surface =
    | { kind: "ns_view"; view: bigint; }
    | { kind: "ui_view"; view: bigint; }
    | { kind: "hwnd"; window: bigint; instance?: bigint; }
    | { kind: "xlib"; display: bigint; window: bigint; screen?: number; }
    | { kind: "wayland"; display: bigint; surface: bigint; }
    | { kind: "android"; window: bigint; }
;

/**
 * One track of a project.
 */
export class Timeline implements Disposable {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Authored data; assigning it preserves this instance's identity.
     * # Errors
     * The wrapper is freed.
     */
    get value(): MTTimeline;
    /**
     * # Errors
     * The wrapper is freed or the input fails validation.
     */
    set value(value: MTTimeline);
    /**
     * # Errors
     * Returns an error if the wrapper is freed or remove fails.
     */
    remove(): void;
    /**
     * The nodes it holds, in the order they play.
     * # Errors
     * The wrapper is freed.
     */
    get nodes(): Array<Node>;
    /**
     * # Errors
     * Returns an error if the wrapper is freed or add node fails.
     */
    addNode(value: Node): void;
    /**
     * # Errors
     * A wrapper is freed or the node cannot be attached.
     */
    insertNode(value: Node, at: number): void;
    /**
     * The document holding it -- the project, or a prefab in it -- or undefined once it has been taken out.
     * # Errors
     * The wrapper is freed or the parent handle cannot be created.
     */
    get parent(): Project | Prefab | undefined;
    /**
     * The identity a `Plan` entry path names.
     * # Errors
     * The wrapper is freed.
     */
    get key(): string;
    /**
     * What it plays as: the authored value with what probing and placing found filled in where it was silent.
     * # Errors
     * The wrapper is freed or probing fails.
     */
    probe(): Promise<MTTimeline>;
}

/**
 * Filters all active instances: 0=error, 1=warn, 2=info, 3=debug.
 */
export function setLogLevel(level: number): void;

/**
 * Routes every line that passes the level filter to `sink`; null or undefined restores the console.
 */
export function setLogSink(sink: LogSink | null | undefined): void;

/**
 * Maps points as x' = a*x + c*y + e, y' = b*x + d*y + f.
 */
export interface Affine2D {
    /**
     * Local X contribution to world X; dimensionless.
     */
    a: number;
    /**
     * Local X contribution to world Y; dimensionless.
     */
    b: number;
    /**
     * Local Y contribution to world X; dimensionless.
     */
    c: number;
    /**
     * Local Y contribution to world Y; dimensionless.
     */
    d: number;
    /**
     * Translation along world X in Plan-composition pixels.
     */
    e: number;
    /**
     * Translation along world Y in Plan-composition pixels.
     */
    f: number;
}

/**
 * A normalized source region cut before fit; the box, anchor, position and rotation are untouched.
 */
export interface Crop {
    /**
     * Left edge as a fraction of the upright source width.
     */
    x: number;
    /**
     * Top edge as a fraction of the upright source height, with Y increasing downward.
     */
    y: number;
    /**
     * Horizontal span as a fraction of the upright source width.
     */
    width: number;
    /**
     * Vertical span as a fraction of the upright source height.
     */
    height: number;
}

/**
 * Why a node the scope reached plays nowhere.
 */
export type Dropped = "silent" | "empty" | "late";

/**
 * How a source fills the box its node declares.
 */
export type Fit = "fit" | "fill" | "stretch";

/**
 * Local layout and source sampling, with the complete transform into the current plan's composition.
 */
export interface Geometry {
    /**
     * Layout box in node-local pixels, before anchor, scale and rotation.
     */
    localBounds: Rect;
    /**
     * Node-local pixels to plan-composition pixels, including all enclosing transforms.
     */
    worldTransform: Affine2D;
    /**
     * Fitted image rectangle in local pixels; absent when fit needs an unprobed source's aspect ratio.
     */
    contentRect?: Rect;
    /**
     * Sampled region over the upright source; absent when fill needs an unprobed source's aspect ratio.
     */
    sourceCrop?: Crop;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTAudioNode extends MTNodeFields {
    /**
     * Built-in or registered source kind; serialized as type.
     */
    type: "audio";
    /**
     * Source URL/path or prefab id/name; required for every kind except placeholder.
     */
    src: string;
}

/**
 * Output canvas and playback defaults shared by the document's timelines and subtitles.
 */
export interface MTComposition {
    /**
     * Canvas [width, height] in pixels; defaults to [1920, 1080] and normalizes to even edges.
     */
    size: Vec2;
    /**
     * Canvas color as #RRGGBB or #RRGGBBAA; defaults to opaque black #000000.
     */
    background?: string;
    /**
     * Playback rate multiplier over the whole composition; defaults to 1.
     */
    speed?: number;
    /**
     * Audio gain multiplied with timeline and node gains; defaults to 1.
     */
    volume?: number;
    /**
     * Output frames per second; defaults to 30, with decimal NTSC rates resolved to exact ratios.
     */
    fps?: number;
    /**
     * Duration in seconds before composition speed; absent derives it from the longest timeline.
     */
    duration?: number;
    /**
     * Mix samples per second, from 8000 through 192000 Hz; defaults to 48000; AAC exports the nearest it carries.
     */
    sampleRate?: number;
    /**
     * Host data the engine never reads, kept as authored.
     */
    userData?: unknown;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTCustomNode extends MTNodeFields {
    /**
     * Built-in or registered source kind; serialized as type.
     */
    type: string;
    /**
     * Source URL/path or prefab id/name; required for every kind except placeholder.
     */
    src: string;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTImageNode extends MTNodeFields {
    /**
     * Built-in or registered source kind; serialized as type.
     */
    type: "image";
    /**
     * Source URL/path or prefab id/name; required for every kind except placeholder.
     */
    src: string;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export type MTNode = MTVideoNode | MTAudioNode | MTImageNode | MTPrefabNode | MTPlaceholderNode | MTCustomNode;

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTNodeFields {
    /**
     * Optional label used with its timeline name for named plan and render selection.
     */
    name?: string;
    /**
     * Source length in seconds at 1x; absent resolves from source metadata or the enclosing placement.
     */
    duration?: number;
    /**
     * Inclusive source trim start in seconds, before speed; defaults to 0.
     */
    start?: number;
    /**
     * Exclusive source trim end in seconds; absent uses duration or the probed source length.
     */
    end?: number;
    /**
     * Playback multiplier combined with ancestor speeds; defaults to 1.
     */
    speed?: number;
    /**
     * Local layout [width, height] in pixels; absent uses the source size or the composition canvas.
     */
    size?: Vec2;
    /**
     * Anchor position in parent-local pixels; defaults to [0, 0].
     */
    position?: Vec2;
    /**
     * Normalized pivot inside the local box; inherits timeline.anchor, whose default is [0.5, 0.5].
     */
    anchor?: Vec2;
    /**
     * Clockwise rotation in degrees around the node anchor; defaults to 0.
     */
    rotation?: number;
    /**
     * Uniform or per-axis scale around the node anchor; defaults to [1, 1].
     */
    scale?: Scale;
    /**
     * Visual alpha multiplier in [0, 1]; defaults to 1.
     */
    opacity?: number;
    /**
     * Audio gain multiplied with all ancestor gains; defaults to 1.
     */
    volume?: number;
    /**
     * Includes a video source's audio when true; defaults to false.
     */
    withAudio?: boolean;
    /**
     * Repeats the trimmed source to fill its placed span; defaults to false.
     */
    loop?: boolean;
    /**
     * Aspect handling inside the local box; defaults to fit.
     */
    fit?: Fit;
    /**
     * Normalized upright source region sampled before fit; absent samples the whole source.
     */
    crop?: Crop;
    /**
     * Fit-only background as #RRGGBB, #RRGGBBAA or `blur(<sigma>px)`; absent adds no background.
     */
    background?: string;
    /**
     * Host data the engine never reads, kept as authored.
     */
    userData?: unknown;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTPlaceholderNode extends MTNodeFields {
    /**
     * Built-in or registered source kind; serialized as type.
     */
    type: "placeholder";
}

/**
 * Authored project or prefab data; effective defaults and probe facts do not overwrite this input.
 */
export interface MTPrefab {
    /**
     * Canvas and playback settings; omission uses the default composition.
     */
    composition?: MTComposition;
    /**
     * Parallel tracks in back-to-front drawing order; defaults to an empty list.
     */
    timelines?: MTTimeline[];
    /**
     * Subtitle tracks drawn above all timelines; defaults to an empty list.
     */
    subtitles?: MTSubtitle[];
    /**
     * Optional authored identifier, also accepted when selecting a prefab by source.
     */
    id?: string;
    /**
     * Optional document label, also accepted when selecting a prefab by source.
     */
    name?: string;
    /**
     * Host data the engine never reads, kept as authored.
     */
    userData?: unknown;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTPrefabNode extends MTNodeFields {
    /**
     * Built-in or registered source kind; serialized as type.
     */
    type: "prefab";
    /**
     * Source URL/path or prefab id/name; required for every kind except placeholder.
     */
    src: string;
}

/**
 * Authored project or prefab data; effective defaults and probe facts do not overwrite this input.
 */
export interface MTProject extends MTPrefab {
    /**
     * Named sub-projects a `prefab` node draws in; each is a whole document of its own.
     */
    prefabs?: MTPrefab[];
}

/**
 * Subtitle overrides; absent fields retain the input ASS style or the generated-script defaults.
 */
export interface MTSrtStyle {
    /**
     * Script-coordinate width in pixels; generated scripts default to 384.
     */
    playResX?: number;
    /**
     * Script-coordinate height in pixels; generated scripts default to 288.
     */
    playResY?: number;
    /**
     * ASS wrapping mode from 0 through 3; generated scripts default to 2 (no automatic wrapping).
     */
    wrapStyle?: number;
    /**
     * Font family override; generated scripts default to Source Han Sans CN Medium.
     */
    fontName?: string;
    /**
     * Font size in script-coordinate pixels, scaled from `PlayRes` to the output canvas.
     */
    fontSize?: number;
    /**
     * Primary text color as #RRGGBB; malformed values fall back to white.
     */
    primaryColor?: string;
    /**
     * Secondary karaoke text color as #RRGGBB; malformed values fall back to white.
     */
    secondaryColor?: string;
    /**
     * Text outline color as #RRGGBB; malformed values fall back to white.
     */
    outlineColor?: string;
    /**
     * Shadow or opaque-box color as #RRGGBB; malformed values fall back to white.
     */
    backColor?: string;
    /**
     * Enables bold text when true; false leaves the input style unchanged.
     */
    bold?: boolean;
    /**
     * Enables italic text when true; false leaves the input style unchanged.
     */
    italic?: boolean;
    /**
     * Enables an underline when true; false leaves the input style unchanged.
     */
    underline?: boolean;
    /**
     * Enables strike-through text when true; false leaves the input style unchanged.
     */
    strikeOut?: boolean;
    /**
     * Horizontal glyph scale as a percentage of the script font size.
     */
    scaleX?: number;
    /**
     * Vertical glyph scale as a percentage of the script font size.
     */
    scaleY?: number;
    /**
     * Extra character spacing in script-coordinate pixels.
     */
    spacing?: number;
    /**
     * ASS text rotation angle in degrees.
     */
    angle?: number;
    /**
     * ASS border mode: 1 for outline and shadow, or 3 for an opaque box.
     */
    borderStyle?: number;
    /**
     * Outline thickness in script-coordinate pixels.
     */
    outline?: number;
    /**
     * Shadow offset in script-coordinate pixels.
     */
    shadow?: number;
    /**
     * Legacy SSA alignment (1-3 bottom, 5-7 top, 9-11 middle), converted to ASS numpad alignment.
     */
    alignment?: number;
    /**
     * Left margin in script-coordinate pixels.
     */
    marginL?: number;
    /**
     * Right margin in script-coordinate pixels.
     */
    marginR?: number;
    /**
     * Vertical margin in script-coordinate pixels, measured from the aligned top or bottom edge.
     */
    marginV?: number;
    /**
     * ASS legacy font encoding identifier; text input remains UTF-8.
     */
    encoding?: number;
}

/**
 * Subtitle source drawn over the owning document's composition canvas.
 */
export interface MTSubtitle {
    /**
     * SRT, ASS or VTT source URL/path resolved in the owning project's resource scope.
     */
    src: string;
    /**
     * Explicit style overrides; absent preserves the input or generated-script style.
     */
    style?: MTSrtStyle;
    /**
     * Host data the engine never reads, kept as authored.
     */
    userData?: unknown;
}

/**
 * One track. Nodes within a track play back-to-back sequentially; tracks stack as layers.
 */
export interface MTTimeline {
    /**
     * Nodes in sequential playback order; defaults to an empty list.
     */
    nodes?: MTNode[];
    /**
     * Optional timeline label used by named plan and render selection.
     */
    name?: string;
    /**
     * Host data the engine never reads, kept as authored.
     */
    userData?: unknown;
    /**
     * Span in seconds before timeline speed; absent derives it from sequential node spans.
     */
    duration?: number;
    /**
     * Root timeline offset in seconds before composition speed; defaults to 0.
     */
    start?: number;
    /**
     * Authored end marker in seconds, retained in snapshots but not used to place this timeline.
     */
    end?: number;
    /**
     * Playback multiplier applied to child nodes; defaults to 1.
     */
    speed?: number;
    /**
     * Audio gain multiplied with composition and node gains; defaults to 1.
     */
    volume?: number;
    /**
     * Canvas [width, height] in pixels for named timeline output; absent uses the composition canvas.
     */
    size?: Vec2;
    /**
     * Parent-local pixel offset applied to child coordinates; defaults to [0, 0].
     */
    position?: Vec2;
    /**
     * Clockwise rotation in degrees around the timeline origin; defaults to 0.
     */
    rotation?: number;
    /**
     * Default normalized anchor for children that omit theirs; defaults to [0.5, 0.5], without moving the timeline.
     */
    anchor?: Vec2;
    /**
     * Uniform or per-axis transform scale around the timeline origin; defaults to [1, 1].
     */
    scale?: Scale;
}

/**
 * One placed thing. `kind` stays a string because a host may register kinds this crate never heard of.
 */
export interface MTVideoNode extends MTNodeFields {
    /**
     * Built-in or registered source kind; serialized as type.
     */
    type: "video";
    /**
     * Source URL/path or prefab id/name; required for every kind except placeholder.
     */
    src: string;
}

/**
 * What a host kind answers at probe time: metadata only. Zero duration means no intrinsic length; zero size, no frame.
 */
export interface NodeReport {
    /**
     * Intrinsic source duration; absent or zero when no fixed length exists.
     */
    duration?: Time;
    /**
     * Intrinsic image width in pixels.
     */
    width?: number;
    /**
     * Intrinsic image height in pixels.
     */
    height?: number;
    /**
     * Whether the source can supply images.
     */
    hasVideo?: boolean;
    /**
     * Whether the source can supply audio samples.
     */
    hasAudio?: boolean;
    /**
     * Whether source images carry alpha.
     */
    hasAlpha?: boolean;
}

/**
 * What a renderer plays from the project: its frame count and canvas, then every view reached on them.
 */
export interface Plan {
    /**
     * Output frame count; valid frame indices are [0, frames).
     */
    frames: number;
    /**
     * The exact frame grid the authored decimal fps resolves to, such as 30000/1001 for 29.97.
     */
    fpsNum: number;
    /**
     * Positive denominator of the exact output frames-per-second ratio.
     */
    fpsDen: number;
    /**
     * The canvas the entries' pixels sit on; a named timeline or node synthesizes its own.
     */
    width: number;
    /**
     * Output canvas height in pixels, in the selected scope's coordinate system.
     */
    height: number;
    /**
     * Whether the plan requests visible output; unprobed source tracks may still be absent.
     */
    hasVideo: boolean;
    /**
     * Whether the plan requests audible output; unprobed source tracks may still be absent.
     */
    hasAudio: boolean;
    /**
     * Every reached timeline, node instance and subtitle, including dropped entries.
     */
    entries: Array<PlanEntry>;
}

/**
 * One placed view; `path` holds its view keys from the root, so each prefab instance is its own.
 */
export interface PlanEntry {
    /**
     * Enclosing prefab-instance keys followed by this view's key; match keys to live handles.
     */
    path: Array<string>;
    /**
     * First frame of its first pass on the plan's grid.
     */
    from: number;
    /**
     * One past its first pass's last frame; a loop repeats past it.
     */
    to: number;
    /**
     * Source seconds per output second: the product of every enclosing layer's speed.
     */
    speed: number;
    /**
     * Why this entry plays nowhere; absent when it contributes to the plan.
     */
    dropped?: Dropped;
    /**
     * The frames it plays, split wherever its source time jumps; a loop starts one per pass.
     */
    segments: Array<Segment>;
    /**
     * Visual placement; absent for timelines, audio-only nodes and placeholders.
     */
    geometry?: Geometry;
}

/**
 * A rectangle in its owner's stated coordinate system and units.
 */
export interface Rect {
    /**
     * Left edge in the owning coordinate system's units.
     */
    x: number;
    /**
     * Top edge in the owning coordinate system's units, with Y increasing downward.
     */
    y: number;
    /**
     * Extent along the owner's local X axis, before any world transform.
     */
    width: number;
    /**
     * Extent along the owner's local Y axis, before any world transform.
     */
    height: number;
}

/**
 * One pull of audio a host is asked for: where it starts, how many frames, and in what format.
 */
export interface SampleAsk {
    /**
     * First source-local time requested.
     */
    from: Time;
    /**
     * Number of interleaved sample frames, independent of channel count.
     */
    frames: number;
    /**
     * Output sample frames per second.
     */
    rate: number;
    channels: number;
}

/**
 * Uniform or per-axis scale multiplier; an omitted scale resolves to [1, 1].
 */
export type Scale = number | Vec2;

/**
 * Frames that play the source forward without a jump.
 */
export interface Segment {
    /**
     * First included output frame on the Plan frame grid.
     */
    from: number;
    /**
     * One past its last frame.
     */
    to: number;
    /**
     * Source seconds shown at `from`.
     */
    sourceTime: number;
}

/**
 * One instant in the host's own timebase: seconds = ticks / timescale, told apart from every other instant exactly.
 */
export interface Time {
    /**
     * Signed ticks at the associated timescale.
     */
    ticks: number;
    /**
     * Ticks per second.
     */
    timescale: number;
}

/**
 * Two coordinates or dimensions in the units stated by the containing field.
 */
export type Vec2 = [number, number];


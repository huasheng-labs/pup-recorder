import type { Engine } from "pup-recorder/mighty-rs";
import type { VideoMeta } from "./frame_server";
export interface DecodeSessionOptions {
    engine: Engine;
    src: string;
    meta: VideoMeta;
}
export declare class DecodeSession {
    readonly src: string;
    readonly meta: VideoMeta;
    private readonly _project;
    private readonly _renderer;
    private readonly _frames;
    private readonly _inflight;
    private _closed;
    private constructor();
    static open({ engine, src, meta }: DecodeSessionOptions): Promise<DecodeSession>;
    getFrame(idx: number): Promise<Buffer | undefined>;
    close(): Promise<void>;
}

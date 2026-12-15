import type { Clock } from "./animation";
interface Tick {
    process: (timestampMs: number, epochMs: number) => void;
}
declare global {
    var __pup_tick__: Tick | undefined;
}
type FrameHook = (ms: number) => void;
export declare function installTickHook(hookFrames?: (clock: Clock) => FrameHook): void;
export {};

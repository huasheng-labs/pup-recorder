import type { Debugger } from "electron";
import { type AdvanceOptions } from "./video/advance";
export declare class Clocks {
    private readonly _epochMs;
    private readonly _workers;
    private _lastMs?;
    attach(cdp: Debugger): Promise<void>;
    tick({ frame, timestampMs, signal }: AdvanceOptions): Promise<void>;
    private expr;
    private adopt;
}

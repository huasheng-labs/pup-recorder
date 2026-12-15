import type { Debugger, Size, WebContents } from "electron";
export declare function send(cdp: Debugger, method: string, params?: object): Promise<unknown>;
export declare function evalIn(cdp: Debugger, expression: string): Promise<unknown>;
export interface Command {
    method: string;
    params?: object;
}
export declare function sendIn(cdp: Debugger, sessionId: string, { method, params }: Command): Promise<unknown>;
export declare function evalInSession(cdp: Debugger, sessionId: string, expression: string): Promise<unknown>;
export declare function advanceVirtualTime(cdp: Debugger, budget: number): Promise<void>;
export declare class VirtualClock {
    private readonly _cdp;
    private readonly _frameMs;
    private _owed;
    constructor(cdp: Debugger, frameMs: number);
    step(): Promise<void>;
    lend(): Promise<void>;
}
export declare function pauseVirtualTime(cdp: Debugger): Promise<void>;
export declare function rebuildDrawable(web: WebContents, size: Size): Promise<void>;

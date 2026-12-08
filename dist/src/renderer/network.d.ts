import type { BrowserWindow } from "electron";
export interface NetworkOptions {
    source: string;
    window: BrowserWindow;
    stubMedia?: boolean;
    /** Added to requests same-origin with source. */
    headers?: Record<string, string>;
    allowLocalDirs: string[];
}
export declare function setInterceptor({ source, window, stubMedia, headers, allowLocalDirs }: NetworkOptions): void;
export declare function unsetInterceptor(window: BrowserWindow): void;

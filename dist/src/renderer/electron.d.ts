export declare function electronOpts(args: unknown[], proxy?: string): Promise<string[]>;
export interface RunElectronAppOptions {
    args: unknown[];
    proxy?: string;
}
export declare function runElectronApp({ args, proxy }: RunElectronAppOptions): Promise<import("../base/process").ProcessHandle>;

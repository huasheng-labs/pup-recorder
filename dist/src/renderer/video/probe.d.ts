import type { Engine } from "pup-recorder/mighty-rs";
export interface ProbeResult {
    width: number;
    height: number;
    duration: number;
}
export declare function probe(engine: Engine, src: string): Promise<ProbeResult>;

type Clock = () => number;
export declare class AnimationHook {
    private readonly _clock;
    private readonly _entries;
    constructor(_clock: Clock);
    install(): void;
    sync(ms: number): void;
    private resume;
    private rebase;
    private rate;
    private time;
    private endTime;
    private cssPaused;
}
export {};

export interface FrameProtocol extends AsyncDisposable {
    retireSessions(): void;
}
export declare function useFrameProtocol(): FrameProtocol;

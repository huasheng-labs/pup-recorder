// Created by Autokaka (qq1909698494@gmail.com) on 2026/02/06.

import z from "zod";

export const DEFAULT_WIDTH = 1920;
export const DEFAULT_HEIGHT = 1080;
export const DEFAULT_FPS = 30;
export const DEFAULT_DURATION = 5;
export const DEFAULT_WINDOW_TIMEOUT = 10;
export const DEFAULT_OUT_FILES = ["out/html.mp4", "out/html.webm"];

export const renderSchema = z.object({
  duration: z.number().describe("Duration in seconds"),
  width: z.number().describe("Video width"),
  height: z.number().describe("Video height"),
  fps: z.number().describe("Frames per second"),
  withAudio: z.boolean().describe("Capture and encode audio"),
  outFiles: z.array(z.string()).describe("Output paths; extension (.mp4/.webm) selects encoder"),
  deterministic: z.boolean().describe("Render by frame rather than recording"),
  disableGpu: z.boolean().describe("Disable GPU rendering, may reduce performance but increase stability"),
  disableHwCodec: z.boolean().describe("Disable hardware video encode and decode (NVENC/NVDEC/VideoToolbox)"),
  ignoreCertificateErrors: z
    .boolean()
    .describe("Record over TLS the platform rejects, e.g. a self-signed intranet host"),
  windowTolerant: z.boolean().describe("Fall back to dom-ready if warmup load times out"),
  windowTimeout: z.number().describe("Window load timeout in seconds"),
  screenshots: z.array(z.number()).describe("Second marks to dump frame bitmaps as PNG"),
  headers: z
    .record(z.string(), z.string())
    .describe("Request headers (JSON object) added to requests same-origin with the source, subresources included"),
  allowLocalDirs: z
    .array(z.string())
    .describe("Directories whose regular files a file:// page may read, its same-origin wall down; none by default"),
  proxy: z.string().optional().describe("Proxy URL every request of the recording goes through, loopback included"),
});

export type RenderOptions = z.infer<typeof renderSchema>;

export type ConsoleCallback = (level: string, message: string) => void;

export type ProgressCallback = (progress: number) => void;

export interface IPCRenderOptions extends RenderOptions {
  source: string;
  signal: AbortSignal;
  onProgress: ProgressCallback;
  onConsole: ConsoleCallback;
}

export interface RenderResult {
  options: RenderOptions;
  written: number;
  outFiles: string[];
  blank: number;
  jank: number;
  screenshots: string[];
}

export const defaultRenderOptions: RenderOptions = {
  width: DEFAULT_WIDTH,
  height: DEFAULT_HEIGHT,
  fps: DEFAULT_FPS,
  duration: DEFAULT_DURATION,
  outFiles: DEFAULT_OUT_FILES,
  withAudio: false,
  deterministic: false,
  disableGpu: false,
  disableHwCodec: false,
  ignoreCertificateErrors: false,
  windowTolerant: false,
  windowTimeout: DEFAULT_WINDOW_TIMEOUT,
  screenshots: [],
  headers: {},
  allowLocalDirs: [],
};

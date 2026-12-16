# pup-recorder

Render a web page to MP4 or WebM with headless Electron. Capture a URL, a local file, or a `data:` document in real time, or step through frames for repeatable renders.

[Install](#install) · [Node API](#api) · [Command line](#cli) · [Production notes](#production)

## Install

Start in your project directory with Node.js 22 or later and Bun 1.4 or later.

```sh
bun add pup-recorder
```

## Try a short capture

Run the installed CLI with an inline HTML page. This example needs no local HTML file or web server.

```sh
node node_modules/pup-recorder/dist/cli.js "data:text/html,<h1>Hello</h1>" -t 3 -d -o hello.mp4
```

Open `hello.mp4` in the current directory. You should see “Hello” for three seconds. Replace the quoted source with a page URL to capture your own content.

## Features

- Offscreen rendering without a display server.
- Real-time recording or deterministic frame-by-frame rendering.
- HEVC encoding with alpha via NVENC or VideoToolbox, with a software fallback.
- Optional AAC audio.

The package includes Electron and a prebuilt `node-av` (FFmpeg). You can run it without installing system FFmpeg or Chrome.

It supports macOS, Linux, and Windows on x64 and arm64. Hardware encoding uses VideoToolbox on macOS and NVENC on Linux or Windows with an NVIDIA GPU.

## API

```ts
import { pup } from "pup-recorder";

const result = await pup("https://example.com", {
  fps: 30,
  duration: 10,
  deterministic: true,
  outFiles: ["out/demo.mp4", "out/demo.webm"],
  onProgress: (pct) => console.log(pct),
  signal: AbortSignal.timeout(120_000),
});

result.outFiles;    // video paths
result.written;     // frames encoded
result.blank;       // blank-frame ratio
result.jank;        // frame-drop score
result.screenshots; // PNG paths
```

All options have defaults. Use `signal` to cancel a run and `onProgress` to track progress from 0 to 100.

## CLI

Record in real time or render ten seconds frame by frame.

```sh
node node_modules/pup-recorder/dist/cli.js https://example.com -o live.mp4
node node_modules/pup-recorder/dist/cli.js https://example.com -t 10 -d -o demo.mp4
```

The package exposes the `pup` command. The examples call its local entry point directly. Run `node node_modules/pup-recorder/dist/cli.js --help` for all options.

- Pass an HTTP(S) URL, a `file://` or `data:` URI, or a filesystem path as the source.
- Use `-o` with comma-separated paths. The extension selects HEVC for `.mp4` or VP9 for `.webm`.
- Set width and height with `-W` and `-H`, frame rate with `-f`, and duration in seconds with `-t`.
- Use `-d` for deterministic mode, `-a` for audio, and `-S` for screenshot times.

## How it works

The parent process manages the CLI, API, and recording lifecycle. It communicates over IPC with an Electron subprocess that renders and encodes the page.

Electron loads the page into a headless offscreen `BrowserWindow`. Each frame arrives as a BGRA bitmap. The encoder preserves alpha for HEVC in MP4 using NVENC, VideoToolbox, or software x265. WebM uses VP9.

The two modes differ in *when* a frame is captured.

**Real-time (default).** The recorder uses wall-clock time for `paint` events. Choose this mode for live WebGL or `<video>` playback. The recorder can drop frames if the machine falls behind.

**Deterministic (`-d`).** Fakes time and advances it one frame at a time. Hooks `requestAnimationFrame`, `setTimeout`/`setInterval`, `Date`, `performance.now`, `getAnimations`, and steps the compositor clock by `1/fps` (`advanceVirtualTime`). Frame N is computed at exactly `N/fps` regardless of CPU time — reproducible, no dropped frames, cache-keyable by input hash.

**Frame sync.** A 1-pixel row at the bottom of each frame encodes the intended timestamp. The capturer decodes it off the bitmap and rejects any frame that doesn't match, defeating compositor coalescing and off-by-one capture.

## Production

pup-recorder is the core rendering engine of [花生AI](https://www.huasheng.cn/), driving ~3.5M video exports a day at five-nines (99.999%) reliability. Development follows production needs [at bilibili](https://jobs.bilibili.com/). Pin a version because releases may introduce breaking changes.

[Report a renderer issue](https://github.com/huasheng-labs/pup-recorder/issues) · [Huasheng Labs](https://github.com/huasheng-labs)

## License

[MIT](LICENSE) © 2026 Autokaka. The bundled x265 binaries are licensed under GPL v2. See [x265 source](https://bitbucket.org/multicoreware/x265_git).

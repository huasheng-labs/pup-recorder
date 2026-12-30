![pup-recorder · Web to video](assets/studio.webp)

<div align="center">

**Record web pages as MP4 or WebM.**

[Install](#install)　[Demo](#try-a-short-capture)　[API](#api)　[CLI](#cli)　[Production](#production)

</div>

pup-recorder turns a URL or HTML animation into a video file on your machine. Use the [CLI](#cli) for a single recording or the [JavaScript API](#api) to render a batch of clips. It runs independently of Huasheng. You don't need an account or the `hs` CLI.

## Install

Open a terminal in your project directory. You'll need Node.js 22.12 or later and Bun 1.4 or later. In an empty directory, run `npm init -y` first to create a local `package.json`. Install the [npm package](https://www.npmjs.com/package/pup-recorder) and check that the CLI loads.

```sh
bun add pup-recorder
node node_modules/pup-recorder/dist/cli.js --help
```

The help screen lists the recording options. Run the examples below from this same directory.

The package targets macOS, Linux and Windows on x64 and arm64. It uses Electron and a prebuilt `node-av` (FFmpeg) dependency, so you can skip installing Chrome and system FFmpeg.

## Try a short capture

Start with a self-contained page. This test needs no HTML file or web server. The first recording downloads Electron from GitHub, so allow time for the download and keep your internet connection active.

```sh
node node_modules/pup-recorder/dist/cli.js "data:text/html,<body bgcolor=white><h1>Hello</h1>" -t 3 -d -o hello.mp4
```

Open **hello.mp4** in the current directory. You should see “Hello” on a white background for three seconds. If your player can't decode HEVC, change the output to `hello.webm` and try again.

## Features

Choose a mode based on what drives your page.

- **Real time** is the default. Use it for live WebGL, video playback or page audio. Add `-a` to capture audio.
- **Frame by frame** (`-d`) advances the page clock in fixed steps. Use it for scripted animations that need a precise frame count. This mode ignores audio.

The output extension selects the codec. MP4 uses HEVC with optional AAC audio. WebM uses VP9 with optional Opus audio. Both run offscreen in headless Electron.

## API

Save this as `capture.mjs` next to your project's `package.json`. Run `node capture.mjs` to render one page to two formats.

```js
import { pup } from "pup-recorder";

const result = await pup("https://example.com", {
  fps: 30,
  duration: 10,
  deterministic: true,
  outFiles: ["out/demo.mp4", "out/demo.webm"],
  onProgress: (pct) => console.log(pct),
  signal: AbortSignal.timeout(120_000),
});

console.log(result.written, result.outFiles);
```

Expect 300 frames and two paths under `out/`. Progress runs from 0 to 100. The result also includes the blank-frame ratio (`blank`), frame-drop score (`jank`) and any PNG paths (`screenshots`).

Pass an options object as the second argument. Use `{}` for the defaults of 1920 × 1080, 30 fps and five seconds of real-time capture.

## CLI

Replace the URL with your own. The first command captures page audio in real time. The second renders ten seconds of silent animation.

```sh
node node_modules/pup-recorder/dist/cli.js https://example.com -a -o live.mp4
node node_modules/pup-recorder/dist/cli.js https://example.com -t 10 -d -o demo.mp4
```

- Set width and height with `-W` and `-H`, frame rate with `-f`, and duration in seconds with `-t`.
- Use `-o demo.mp4,demo.webm` for two outputs. Add `-S 1,2` to save screenshots at one and two seconds.
- Supply an HTTP(S) URL, a `data:` URI, or a local page. For a local file, explicitly allow its directory as shown below.

### Local HTML

For a trusted animation, put `index.html` and its assets in a dedicated folder named `scene`. Run this from its parent directory.

```sh
node node_modules/pup-recorder/dist/cli.js scene/index.html --allow-local-dirs scene -d -o scene.mp4
```

If the recorder reports that the source is outside the allowed directories, check that the page is a regular file inside `scene`. Only allow directories whose contents you intend the page to read. The API takes a `file://` URL and `allowLocalDirs: ["scene"]`.

## How it works

The parent process manages the CLI, API, and recording lifecycle. It communicates over IPC with an Electron subprocess that renders and encodes the page.

Electron loads the page into a headless offscreen `BrowserWindow`. Each frame arrives as a BGRA bitmap. The encoder preserves alpha for HEVC in MP4 using NVENC, VideoToolbox, or software x265. WebM uses VP9.

The two modes differ in *when* a frame is captured.

**Real-time (default).** The recorder uses wall-clock time for `paint` events. Choose this mode for live WebGL or `<video>` playback. The recorder can drop frames if the machine falls behind.

**Deterministic (`-d`).** The recorder advances the compositor clock by `1/fps` for each frame. It coordinates animation callbacks, timers and browser animations with that clock. For repeatable results, keep the page data and assets fixed between runs.

**Frame sync.** A 1-pixel row at the bottom of each frame encodes the intended timestamp. The capturer decodes it off the bitmap and rejects any frame that doesn't match, defeating compositor coalescing and off-by-one capture.

## Production

[Bilibili](https://jobs.bilibili.com/) uses pup-recorder to render web content for [Huasheng](https://www.huasheng.cn/) videos. For your own pipeline, pin the package version and test a representative clip before upgrading.

- **Encoding fails.** Try `--disable-hw-codec` to isolate hardware codec issues. Hardware encoding uses VideoToolbox on macOS or NVENC on supported NVIDIA systems.
- **A page times out.** Check that the recording machine can reach the page and its assets. For a slow page, raise the default ten-second load timeout with `--window-timeout 30`.
- **Frames drop.** Check `jank` in the API result. For a scripted animation, compare the same clip in frame-by-frame mode.

[Report a renderer issue](https://github.com/huasheng-labs/pup-recorder/issues) · [Huasheng Labs](https://github.com/huasheng-labs)

## License

[MIT](LICENSE) © 2026 Autokaka. The bundled x265 binaries are licensed under GPL v2. See [x265 source](https://bitbucket.org/multicoreware/x265_git).

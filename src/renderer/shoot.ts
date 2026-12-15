// Created by Autokaka (qq1909698494@gmail.com) on 2026/03/13.

import type { BrowserWindow, NativeImage, Size } from "electron";
import { pauseVirtualTime, rebuildDrawable, VirtualClock } from "../base/cdp";
import { EncoderPipeline } from "../base/encoder/pipeline";
import { sizeEquals } from "../base/image";
import { logger } from "../base/logging";
import { BLANK_WARN_RATIO, BlankStats } from "../base/quality/blank";
import { DropStats, JANK_WARN_SCORE } from "../base/quality/drop";
import { periodical } from "../base/timing";
import { FirstFrameGate, type CapturedFrame as Frame } from "./frame_gate";
import type { IpcDonePayload } from "./ipc";
import type { IPCRenderOptions } from "./schema";
import { ScreenshotTaker } from "./screenshot";
import { decodeStego, drawStego, FRAME_SYNC_MARKER_WIDTH, waitStegoTick } from "./stego";
import { Clocks } from "./tick";
import { useFrameProtocol } from "./video/protocol";
import { disposeWindow, loadWindow } from "./window";

const TAG = "[Shoot]";
const RENDER_FPS = 240;

interface PaintOptions {
  source: string;
  fps: number;
  win: BrowserWindow;
  clock: VirtualClock;
  size: Size;
  ms: number;
}

// Waits for a composited frame whose stego row matches ms; on the first frame only, FirstFrameGate holds the first match as baseline and only lets a later composite that differs beyond threshold through, so a stego row landing before the page's first paint cannot be captured as an empty frame 0.
async function paint({ win, clock, fps, size, ms }: PaintOptions): Promise<Frame | undefined> {
  let clearDirtyCheck: VoidFunction | undefined;
  const frameSize: Size = { width: size.width, height: size.height + 1 };
  const isFirstFrame = Math.abs(1000 / fps - ms) < 1;
  // Gate waits at most 300ms for a differing frame; a page that stays blank is accepted as-is.
  const gate = isFirstFrame ? new FirstFrameGate({ width: size.width, height: size.height, windowMs: 300 }) : undefined;
  // A row missing or far behind means the compositor lost the stego canvas, as a GPU process loss does.
  let lost = false;
  let lent = 0;
  try {
    return await new Promise<Frame | undefined>((resolve) => {
      const handler = (_e: unknown, _d: unknown, image: NativeImage): void => {
        const imageSize = image.getSize();
        if (!sizeEquals(imageSize, frameSize)) {
          return; // not a full output frame (e.g. a partial repaint sliver)
        }
        // Decode the 2-row tail first; the full-frame readback (~8MB memcpy) is paid only on a match.
        const sliver = image.crop({ x: 0, y: frameSize.height - 2, width: FRAME_SYNC_MARKER_WIDTH, height: 2 });
        const ts = decodeStego(sliver.toBitmap(), { width: FRAME_SYNC_MARKER_WIDTH, height: 2 });
        lost = ts === undefined || ms - ts > 1500 / fps;
        if (ts === undefined || ms - ts > 1) {
          return; // stego row still behind the target timestamp
        }
        const frame = { ts, pix: image.toBitmap().subarray(0, size.width * size.height * 4) };
        // Without the gate every match is final; with it, only a frame that differs from the baseline lands.
        if (gate && gate.accept(frame, performance.now()) === undefined) {
          return;
        }
        win.webContents.off("paint", handler);
        resolve(frame);
      };
      win.webContents.on("paint", handler);
      const timeout = isFirstFrame ? fps * 10 : fps * 5;
      // A tick lasts one frame, so below 2fps every tick rebuilds.
      const refreshFps = Math.max(1, Math.floor(isFirstFrame ? fps : fps / 2));
      clearDirtyCheck = periodical(async (stuck) => {
        if (stuck >= timeout) {
          logger.warn(TAG, `paint timeout @ ${ms}`);
          win.webContents.off("paint", handler);
          resolve(gate?.baseline);
        } else if (gate?.expired(performance.now())) {
          // No differing frame inside the window: the page starts blank, its true first frame is the baseline.
          win.webContents.off("paint", handler);
          resolve(gate.baseline);
        } else if (lost && lent < fps) {
          // Capped at a second per frame: a compositor that stays lost must not run the page's clock away.
          lent++;
          logger.debug(TAG, `stego row lost @ ${ms}, lending virtual time`);
          await Promise.all([clock.lend(), drawStego(win.webContents, ms)]).catch((e) => {
            // The next frame's own bounded draw fails the shoot if the renderer stopped answering.
            logger.debug(TAG, "stego redraw failed:", e);
          });
        } else if (stuck % refreshFps === 0) {
          await rebuildDrawable(win.webContents, frameSize);
        }
        return undefined;
      }, 1000 / fps);
    });
  } finally {
    clearDirtyCheck?.();
  }
}

export async function shoot(options: IPCRenderOptions): Promise<IpcDonePayload> {
  const { source, fps, width, height, duration, withAudio, outFiles, disableHwCodec, signal, onProgress } = options;
  if (withAudio) {
    logger.warn(TAG, "audio will be ignored on this mode");
  }
  const taker = new ScreenshotTaker({ marks: options.screenshots, width, height, outFiles });

  await using frames = useFrameProtocol();
  const tInit = performance.now();
  const clocks = new Clocks();
  const onCreated = async (w: BrowserWindow) => {
    frames.retireSessions();
    await clocks.attach(w.webContents.debugger);
  };
  const winP = loadWindow({ source, renderer: options, signal, onCreated });
  await using pipeline = await EncoderPipeline.create({ width, height, fps, outFiles, withAudio, disableHwCodec });
  const win = await winP;
  logger.debug(TAG, "init done:", { source, cost: Math.round(performance.now() - tInit) });

  const total = Math.ceil(fps * duration);
  const frameInterval = 1000 / fps;

  let written = 0;
  let progress = 0;
  let held = 0;
  let lastFrame: Frame | undefined;
  let screenshots: string[] = [];
  const blankStats = new BlankStats(width, height);
  const dropStats = new DropStats(fps);
  const cdp = win.webContents.debugger;
  const clock = new VirtualClock(cdp, frameInterval);
  const main = win.webContents.mainFrame;
  const iframe = main.frames[0];
  try {
    // Compositor/capture cadence cap, NOT output fps; frames are damage-driven per virtual step.
    win.webContents.setFrameRate(RENDER_FPS);
    await pauseVirtualTime(cdp);

    // Video opens land on wall time while the capture clock is virtual; prime one tick at 0 so frame 0's stego match composites the first painted frame, not the pre-open empty canvas.
    if (total > 0 && iframe) {
      await clocks.tick({ frame: iframe, timestampMs: 0, signal });
    }

    for (let frameId = 0; frameId < total; frameId++) {
      signal?.throwIfAborted();
      const frameMs = (frameId + 1) * frameInterval;

      // Arm before drawStego so the commit ack can't be missed; branch catch keeps an early tick failure from orphaning it.
      const swapped = waitStegoTick(win.webContents);
      swapped.catch(() => {});
      // Independent targets (iframe clock vs main-frame stego canvas): one concurrent hop instead of two serial ones.
      try {
        await Promise.all([
          clocks.tick({ frame: iframe, timestampMs: frameMs, signal }),
          drawStego(win.webContents, frameMs),
        ]);
        await Promise.all([clock.step(), swapped]);
      } catch (e) {
        signal?.throwIfAborted();
        throw new Error(
          `${e instanceof Error ? e.message : String(e)} @ frame ${frameId}/${total} (${Math.round(frameMs)}ms)`,
          { cause: e },
        );
      }
      const painted = await paint({ source, fps, win, clock, size: { width, height }, ms: frameMs });
      if (painted) {
        held = 0;
        dropStats.wrote();
      } else {
        held++;
        dropStats.dropped(1);
      }
      const frame = painted ?? lastFrame;
      if (!frame || held >= fps) {
        throw new Error(`renderer exausted @ ${frameMs}`);
      }
      // The stamp is the floored ms of a whole frame number, so rounding recovers that number exactly.
      const repeat = Math.max(1, Math.round(frame.ts / frameInterval) - frameId);
      lastFrame = frame;
      for (let i = 0; i < repeat; i++) {
        taker.capture(frameMs, frame.pix);
        blankStats.sample(frame.pix);
        // Awaited: the limiter queues without bound, so an encoder slower than capture pins one full BGRA frame per backlog entry.
        await pipeline.encodeBGRA(frame.pix);
        written++;
      }
      const newProgress = Math.floor((written / total) * 100);
      if (newProgress !== progress) {
        progress = newProgress;
        onProgress(progress);
      }
    }
  } finally {
    await disposeWindow(win);
    await pipeline.finish();
    screenshots = await taker.finish(lastFrame?.pix);
  }

  if (written === 0) {
    throw new Error("no frames captured");
  } else {
    const blank = blankStats.finalize();
    if (blank >= BLANK_WARN_RATIO) {
      logger.warn(TAG, `${source} blank-frame ratio ${Math.round(blank * 100)}% — possible white/blank screen`);
    }
    const { jank } = dropStats.finalize();
    if (jank >= JANK_WARN_SCORE) {
      logger.warn(TAG, `${source} jank score ${jank.toFixed(2)} — frames held past paint timeout`);
    }
    return { written, outFiles, blank, jank, screenshots };
  }
}

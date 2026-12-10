// Created by Autokaka (qq1909698494@gmail.com) on 2026/02/27.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BrowserWindow, ipcMain, webFrameMain } from "electron";
import { pupPkgRoot, pupPreload } from "../base/constants";
import { logger } from "../base/logging";
import { useRetry } from "../base/retry";
import { sleep } from "../base/timing";
import { AUDIO_ARG, WORLD_ARG, WORLD_CHANNEL, type WorldMode } from "../runtime/world";
import { setInterceptor, unsetInterceptor } from "./network";
import { createStegoURL, serveStego } from "./protocol";
import type { IPCRenderOptions } from "./schema";

const TAG = "[Window]";
const TIMEOUT_ERROR = new Error("window timeout");
const CONSOLE_IGNORES = ["Mixed Content: The page at"];

interface FinishOptions {
  source: string;
  win: BrowserWindow;
  action: () => void;
  timeoutMs: number;
  tolerant?: boolean;
  signal?: AbortSignal;
}

function waitForFinish({ source, win, action, timeoutMs, tolerant, signal }: FinishOptions) {
  return new Promise<void>((resolve, reject) => {
    let domReady = false;
    // Tolerant proceeds on a partial DOM only as a timeout fallback — starting on bare dom-ready leaves the load pending and wedges virtual time.
    const timeout = setTimeout(() => done(tolerant && domReady ? undefined : TIMEOUT_ERROR), timeoutMs);
    const done = (err?: unknown) => {
      clearTimeout(timeout);
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    };
    signal?.throwIfAborted();
    signal?.addEventListener("abort", () => done(signal.reason), {
      once: true,
    });
    win.webContents.once("dom-ready", () => {
      logger.debug(TAG, "dom-ready:", { source });
      domReady = true;
    });
    win.webContents.once("did-stop-loading", () => {
      logger.debug(TAG, "did-stop-loading:", { source });
      done();
    });
    win.webContents.on("did-fail-load", (_e, code, desc, url, isMainFrame, processId, routingId) => {
      // The page is the stego wrapper's #target iframe, so a direct child of the main frame failing is the page failing.
      const parent = webFrameMain.fromId(processId, routingId)?.parent;
      const isPage = isMainFrame || parent?.frameTreeNodeId === win.webContents.mainFrame.frameTreeNodeId;
      // A browser still renders a page whose subframe failed; only the page itself failing ends the load.
      if (!isPage) {
        logger.warn(TAG, "subframe did-fail-load:", { url, code, desc });
        return;
      }
      const msg = `did-fail-load: ${JSON.stringify({ url, source, code, desc })}`;
      logger.error(TAG, msg);
      done(new Error(msg));
    });
    win.webContents.once("preload-error", (_e, _path, error) => {
      logger.error(TAG, `preload-error: ${JSON.stringify({ source, message: error.message })}`);
      done(error);
    });
    win.webContents.once("render-process-gone", (_e, { exitCode, reason }) => {
      const msg = `render-process-gone: ${JSON.stringify({ source, exitCode, reason })}`;
      logger.error(TAG, msg);
      done(new Error(msg));
    });
    action();
  });
}

export function disposeWindow(win: BrowserWindow) {
  return new Promise<void>((resolve) => {
    unsetInterceptor(win);
    const timer = setTimeout(() => {
      try {
        logger.warn(TAG, "force close");
        win.destroy();
      } catch {}
      done();
    }, 1000);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    win.webContents.stopPainting();
    win.webContents.debugger.detach();
    win.once("closed", done);
    win.close();
  });
}

export type WindowCreatedCallback = (window: BrowserWindow) => void | Promise<void>;

export interface WindowOptions {
  source: string;
  renderer: IPCRenderOptions;
  tolerant?: boolean;
  onCreated?: WindowCreatedCallback;
  signal?: AbortSignal;
}

// Page-world hook bundles; the preload evaluates the named one in the main world of every frame it lands in.
const WORLD_SCRIPTS: Record<WorldMode, string> = {
  shoot: join(pupPkgRoot, "dist", "runtime", "shoot.global.js"),
  render: join(pupPkgRoot, "dist", "runtime", "render.global.js"),
  audio: join(pupPkgRoot, "dist", "runtime", "audio.global.js"),
};

// The sandboxed preload cannot read files, so main serves the bundle; hasOwn keeps a compromised renderer off prototype keys.
ipcMain.on(WORLD_CHANNEL, (event, mode: WorldMode) => {
  event.returnValue = Object.hasOwn(WORLD_SCRIPTS, mode) ? readFileSync(WORLD_SCRIPTS[mode], "utf-8") : "";
});

function pickWorldMode(renderer: IPCRenderOptions): WorldMode {
  return renderer.deterministic ? "shoot" : renderer.withAudio ? "audio" : "render";
}

async function openWindow({ source, renderer, tolerant, signal, onCreated }: WindowOptions): Promise<BrowserWindow> {
  const { width, height } = renderer;

  const win = new BrowserWindow({
    width,
    height: height + 1,
    minWidth: width,
    minHeight: height + 1,
    maxWidth: width,
    maxHeight: height + 1,
    resizable: false,
    minimizable: false,
    movable: false,
    show: false,
    transparent: true,
    backgroundColor: undefined,
    frame: false,
    webPreferences: {
      offscreen: true,
      backgroundThrottling: false,
      // Carries the bridge preload into the target iframe; node stays off, as nodeIntegration keeps its false default.
      nodeIntegrationInSubFrames: true,
      webSecurity: renderer.allowLocalDirs.length === 0,
      // The wrapper is a secure scheme, so it upgrades the target to https and every http subresource it owns turns mixed.
      allowRunningInsecureContent: true,
      experimentalFeatures: true,
      preload: pupPreload,
      additionalArguments: [`${WORLD_ARG}${pickWorldMode(renderer)}`, ...(renderer.withAudio ? [AUDIO_ARG] : [])],
    },
  });
  if (renderer.proxy) {
    // WebRTC UDP cannot go through an HTTP proxy, so only proxied TCP may carry it.
    win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  }
  setInterceptor({
    source,
    window: win,
    stubMedia: renderer.deterministic,
    headers: renderer.headers,
    allowLocalDirs: renderer.allowLocalDirs,
  });
  win.webContents.debugger.attach("1.3");
  await serveStego(win.webContents.debugger);
  await onCreated?.(win);

  win.webContents.on("console-message", ({ level, message, lineNumber, sourceId }) => {
    // Drop headless noise: security warnings and http→https auto-upgrade notices for internal-proxy assets.
    if (level === "warning" && CONSOLE_IGNORES.find((i) => message.startsWith(i))) {
      return;
    }
    const msgs = [TAG, "console:", { message, lineNumber, sourceId, source }];
    level === "error" ? logger.error(...msgs) : logger.debug(...msgs);
    renderer.onConsole(level, message);
  });

  try {
    const url = createStegoURL(source, { width, height });
    await waitForFinish({
      source,
      win,
      action: () => win.loadURL(url),
      timeoutMs: renderer.windowTimeout * 1000,
      tolerant,
      signal,
    });
  } catch (e) {
    await disposeWindow(win);
    throw e;
  }

  return win;
}

const openWindowWithRetry = useRetry({ fn: openWindow, maxAttempts: 2 });

export async function loadWindow({ source, renderer, onCreated, signal }: WindowOptions): Promise<BrowserWindow> {
  signal?.throwIfAborted();
  let warmup: BrowserWindow | undefined;
  let error: unknown;
  try {
    warmup = await openWindowWithRetry({ source, renderer, signal });
  } catch (e) {
    error = e;
  }

  const open = () => {
    return openWindow({
      source,
      renderer,
      onCreated,
      signal,
      tolerant: renderer.windowTolerant,
    });
  };

  if (renderer.windowTolerant && error === TIMEOUT_ERROR) {
    logger.warn(TAG, `warmup timeout: ${source}, falling back to dom-ready`);
    return await open();
  }

  if (error) {
    const { message, stack } = error as Error;
    throw new Error(`failed to warmup window: ${JSON.stringify({ source, message, stack })}`);
  }

  if (warmup) {
    warmup.webContents.removeAllListeners();
    unsetInterceptor(warmup);
    await sleep(2000);
    await disposeWindow(warmup);
  }

  try {
    return await open();
  } catch (e) {
    const { message, stack } = e as Error;
    throw new Error(`failed to load window: ${JSON.stringify({ source, message, stack })}`);
  }
}

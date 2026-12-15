// Created by Autokaka (qq1909698494@gmail.com) on 2026/03/13.

import type { Debugger, Size, WebContents } from "electron";
import { withTimeout } from "./timing";

const CDP_TIMEOUT_MS = 5_000;
// A page whose tasks keep posting tasks (a postMessage ping-pong) never idles, and virtual time only advances on idle.
const MAX_STARVED_TASKS = 1_000;

export function send(cdp: Debugger, method: string, params?: object): Promise<unknown> {
  return withTimeout(cdp.sendCommand(method, params), CDP_TIMEOUT_MS, `cdp.${method}`);
}

export function evalIn(cdp: Debugger, expression: string): Promise<unknown> {
  return withTimeout(send(cdp, "Runtime.evaluate", { expression }), CDP_TIMEOUT_MS, "evalIn");
}

export interface Command {
  method: string;
  params?: object;
}

export function sendIn(cdp: Debugger, sessionId: string, { method, params }: Command): Promise<unknown> {
  return withTimeout(cdp.sendCommand(method, params, sessionId), CDP_TIMEOUT_MS, `cdp.${method}`);
}

export function evalInSession(cdp: Debugger, sessionId: string, expression: string): Promise<unknown> {
  return sendIn(cdp, sessionId, { method: "Runtime.evaluate", params: { expression } });
}

export function advanceVirtualTime(cdp: Debugger, budget: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cdp.off("message", handler);
      reject(new Error(`advanceVirtualTime timed out after ${CDP_TIMEOUT_MS}ms`));
    }, CDP_TIMEOUT_MS);

    const handler = (_: Electron.Event, method: string) => {
      if (method === "Emulation.virtualTimeBudgetExpired") {
        clearTimeout(timeout);
        cdp.off("message", handler);
        resolve();
      }
    };
    cdp.on("message", handler);
    // The starvation cap counts tasks, not wall time, so where a storming page advances does not depend on machine speed.
    send(cdp, "Emulation.setVirtualTimePolicy", {
      policy: "advance",
      budget,
      maxVirtualTimeTaskStarvationCount: MAX_STARVED_TASKS,
    }).catch((e) => {
      clearTimeout(timeout);
      cdp.off("message", handler);
      reject(e);
    });
  });
}

// A renderer rebuilding its compositor after a GPU loss waits on virtual time, so the clock lends it some and later frames pay it back.
export class VirtualClock {
  private readonly _cdp: Debugger;
  private readonly _frameMs: number;
  private _owed = 0;

  constructor(cdp: Debugger, frameMs: number) {
    this._cdp = cdp;
    this._frameMs = frameMs;
  }

  async step(): Promise<void> {
    const repaid = Math.min(this._owed, this._frameMs / 2);
    this._owed -= repaid;
    await advanceVirtualTime(this._cdp, this._frameMs - repaid);
  }

  async lend(): Promise<void> {
    this._owed += this._frameMs;
    await advanceVirtualTime(this._cdp, this._frameMs);
  }
}

export async function pauseVirtualTime(cdp: Debugger): Promise<void> {
  await send(cdp, "Emulation.setVirtualTimePolicy", { policy: "pause" });
}

export async function rebuildDrawable(web: WebContents, size: Size) {
  try {
    const cdp = web.debugger;
    await send(cdp, "Emulation.clearDeviceMetricsOverride", {});
    await send(cdp, "Emulation.setDeviceMetricsOverride", {
      ...size,
      deviceScaleFactor: 1,
      mobile: false,
    });
    web.invalidate();
  } catch {
    // Sth like teardown detach rejects in-flight CDP sends; a lost repaint kick is harmless.
  }
}

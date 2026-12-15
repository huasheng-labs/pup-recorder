// Created by Autokaka (qq1909698494@gmail.com) on 2026/04/01.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Debugger } from "electron";
import { evalInSession, send, sendIn } from "../base/cdp";
import { pupPkgRoot } from "../base/constants";
import { logger } from "../base/logging";
import { withTimeout } from "../base/timing";
import { executeIn } from "./frame_eval";
import { type AdvanceOptions, advanceVideos } from "./video/advance";

const TAG = "[Clocks]";
const WORKER_HOOK = join(pupPkgRoot, "dist", "runtime", "worker.global.js");
const AUTO_ATTACH = {
  method: "Target.setAutoAttach",
  params: { autoAttach: true, waitForDebuggerOnStart: true, flatten: true },
};

interface TargetInfo {
  type: string;
}

interface AttachedTarget {
  sessionId: string;
  targetInfo: TargetInfo;
}

interface HookedWorker {
  cdp: Debugger;
  // A worker the page terminates never answers a pending evaluation, so its detachment ends the wait instead.
  gone: PromiseWithResolvers<void>;
}

// Every hooked clock of a shoot: the page's frames hook themselves, and CDP holds each worker at start to hook it.
export class Clocks {
  private readonly _epochMs = Date.now();
  private readonly _workers = new Map<string, HookedWorker>();
  private _lastMs?: number;

  async attach(cdp: Debugger): Promise<void> {
    const hook = readFileSync(WORKER_HOOK, "utf-8");
    cdp.on("message", (_e, method, params) => {
      if (method === "Target.attachedToTarget") {
        this.adopt(cdp, hook, params);
      } else if (method === "Target.detachedFromTarget") {
        this._workers.get(params.sessionId)?.gone.resolve();
        this._workers.delete(params.sessionId);
      }
    });
    await send(cdp, AUTO_ATTACH.method, AUTO_ATTACH.params);
  }

  async tick({ frame, timestampMs, signal }: AdvanceOptions): Promise<void> {
    if (!frame) {
      return;
    }
    this._lastMs = timestampMs;
    const expr = this.expr(timestampMs);
    // Every hooked frame owns a paused clock; a nested frame left undriven never fires its timers, rAF or videos.
    const frames = frame.framesInSubtree.filter((f) => !f.detached);
    await Promise.all([
      ...frames.flatMap((f) => [
        withTimeout(executeIn(f, expr), 5_000, "tick.executeJavaScript"),
        advanceVideos({ frame: f, timestampMs, signal }),
      ]),
      ...[...this._workers].map(([id, { cdp, gone }]) => Promise.race([evalInSession(cdp, id, expr), gone.promise])),
    ]);
  }

  private expr(timestampMs: number): string {
    return `globalThis.__pup_tick__?.process(${timestampMs},${this._epochMs})`;
  }

  private adopt(cdp: Debugger, hook: string, { sessionId, targetInfo }: AttachedTarget): void {
    const isWorker = targetInfo.type === "worker";
    // Tracked before any await, so a worker ending while it is hooked still has its detachment seen.
    if (isWorker) {
      this._workers.set(sessionId, { cdp, gone: Promise.withResolvers() });
    }
    const hooked = async () => {
      // A frame or worker announces the workers it starts only to its own session.
      await sendIn(cdp, sessionId, AUTO_ATTACH);
      if (isWorker) {
        await evalInSession(cdp, sessionId, hook);
        // A worker started mid-capture joins the timeline where it stands, before its script runs a line.
        if (this._lastMs !== undefined) {
          await evalInSession(cdp, sessionId, this.expr(this._lastMs));
        }
      }
    };
    hooked()
      .catch((e) => {
        // A worker that ended while it was hooked has nothing left on real time.
        if (!isWorker || this._workers.has(sessionId)) {
          logger.warn(TAG, "left on real time:", targetInfo.type, e);
        }
      })
      // A target held at start runs nothing until released; a release fails only for a target already gone.
      .finally(() => sendIn(cdp, sessionId, { method: "Runtime.runIfWaitingForDebugger" }).catch(() => {}));
  }
}

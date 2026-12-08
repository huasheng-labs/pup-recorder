// Created by Autokaka (qq1909698494@gmail.com) on 2026/04/01.

import { withTimeout } from "../base/timing";
import { executeIn } from "./frame_eval";
import { type AdvanceOptions, advanceVideos } from "./video/advance";

export const TICK_SYMBOL = "__pup_tick__";

export async function tick(args: AdvanceOptions) {
  const { frame, timestampMs, signal } = args;
  if (!frame) {
    return;
  }
  const expr = `window.${TICK_SYMBOL}&&window.${TICK_SYMBOL}.process(${timestampMs})`;
  // Every hooked frame owns a paused clock; a nested frame left undriven never fires its timers, rAF or videos.
  const frames = frame.framesInSubtree.filter((f) => !f.detached);
  await Promise.all(
    frames.flatMap((f) => [
      withTimeout(executeIn(f, expr), 5_000, "tick.executeJavaScript"),
      advanceVideos({ frame: f, timestampMs, signal }),
    ]),
  );
}

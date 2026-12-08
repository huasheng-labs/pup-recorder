// Created by Autokaka (qq1909698494@gmail.com) on 2026/12/08.

import type { WebFrameMain } from "electron";

const GONE_POLL_MS = 50;
// Blink rejects with this literal when a frame runs no script (sandboxed without allow-scripts, or no script context).
const NOT_RUN = "Script not run";

// A script queued in a document that is removed or navigated away never settles, so leaving that document ends the wait.
export function executeIn(frame: WebFrameMain, expr: string): Promise<unknown> {
  const token = frame.frameToken;
  return new Promise((resolve, reject) => {
    const poll = setInterval(() => (frame.detached || frame.frameToken !== token) && done(undefined), GONE_POLL_MS);
    const done = (value: unknown) => {
      clearInterval(poll);
      resolve(value);
    };
    frame.executeJavaScript(expr).then(done, (e) => {
      if (e === NOT_RUN) {
        return done(undefined);
      }
      clearInterval(poll);
      reject(e);
    });
  });
}

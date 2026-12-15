// Created by Autokaka (qq1909698494@gmail.com) on 2026/12/08.

import type { WebFrameMain } from "electron";

const GONE_POLL_MS = 50;
const ALIVE_MS = 5_000;
// Blink rejects with this literal when a frame runs no script (sandboxed without allow-scripts, or no script context).
const NOT_RUN = "Script not run";

// A script in a document left behind never settles and one in a renderer blocked in a native call never answers, so both end the wait.
export function executeIn(frame: WebFrameMain, expr: string): Promise<unknown> {
  const token = frame.frameToken;
  return new Promise((resolve, reject) => {
    let answered = true;
    const heard = () => {
      answered = true;
    };
    const poll = setInterval(() => (frame.detached || frame.frameToken !== token) && done(undefined), GONE_POLL_MS);
    const alive = setInterval(() => {
      if (!answered) {
        return fail(new Error(`renderer answered no script for ${ALIVE_MS}ms`));
      }
      answered = false;
      frame.executeJavaScript("0").then(heard, heard);
    }, ALIVE_MS);
    const settle = () => {
      clearInterval(poll);
      clearInterval(alive);
    };
    const done = (value: unknown) => {
      settle();
      resolve(value);
    };
    const fail = (e: unknown) => {
      settle();
      reject(e);
    };
    frame.executeJavaScript(expr).then(done, (e) => (e === NOT_RUN ? done(undefined) : fail(e)));
  });
}

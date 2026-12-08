// Created by Autokaka (qq1909698494@gmail.com) on 2026/12/08.

import type { WebFrameMain } from "electron";

const DETACH_POLL_MS = 50;

// A frame removed while a script is queued in it never settles that script, so its removal ends the wait.
export function executeIn(frame: WebFrameMain, expr: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const poll = setInterval(() => frame.detached && done(undefined), DETACH_POLL_MS);
    const done = (value: unknown) => {
      clearInterval(poll);
      resolve(value);
    };
    frame.executeJavaScript(expr).then(done, (e) => {
      clearInterval(poll);
      reject(e);
    });
  });
}

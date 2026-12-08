// Created by Autokaka (qq1909698494@gmail.com) on 2026/02/25.

import { rmSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromiumOptions } from "../base/chromium";
import { pupApp } from "../base/constants";
import { logger } from "../base/logging";
import { exec, PUP_ARGS_KEY } from "../base/process";

export async function electronOpts(args: unknown[], proxy?: string) {
  const flags = await chromiumOptions({
    disableGpu: args.includes("--disable-gpu"),
    disableWebSecurity: args.includes("--allow-local-dirs"),
    ignoreCertificateErrors: args.includes("--ignore-certificate-errors"),
    proxy,
  });
  return [...flags, "headless=new"];
}

const TAG = "[Electron]";

export interface RunElectronAppOptions {
  args: unknown[];
  proxy?: string;
}

export async function runElectronApp({ args, proxy }: RunElectronAppOptions) {
  // Lazy: electron's entry throws if the binary is absent, so util-only consumers must not load it at import time.
  const { default: electron } = await import("electron");
  const opts = await electronOpts(args, proxy);
  // Per-process profile: isolates this call's Chromium cache (warmup windows share it via defaultSession), wiped on close.
  const profileDir = await mkdtemp(join(tmpdir(), "pup-profile-"));
  const electronArgs = opts.map((a) => `--${a}`);
  electronArgs.push(`--user-data-dir=${profileDir}`);
  // Large data: source would blow the argv per-arg limit; stage it as a file the child reads.
  const argsFile = join(profileDir, "args.json");
  await writeFile(argsFile, JSON.stringify(args));
  electronArgs.push(`${PUP_ARGS_KEY}=${argsFile}`);
  const cmd = [electron, ...electronArgs, pupApp].join(" ");
  logger.debug(TAG, cmd);

  // node-av reads/decodes/encodes on the libuv pool; a stalled Range read holds a thread, so 4 starve the encoder (16 fits a 3x3 grid).
  const env: NodeJS.ProcessEnv = { UV_THREADPOOL_SIZE: "16", ...process.env, RUST_BACKTRACE: "full" };
  const handle = exec(cmd, { stdio: ["ignore", "pipe", "pipe", "ipc"], env });
  // close, not exit: a failed spawn emits error + close only.
  handle.process.once("close", () => {
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch (e) {
      logger.warn(TAG, "profile cleanup failed:", e);
    }
  });
  return handle;
}

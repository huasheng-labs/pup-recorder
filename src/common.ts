// Created by Autokaka (qq1909698494@gmail.com) on 2026/02/09.

import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { program } from "commander";
import { logger } from "./base/logging";
import { noerr } from "./base/noerr";
import { parseArray, parseNumber, parseString } from "./base/parser";
import { pargs } from "./base/process";
import { defaultRenderOptions, type RenderOptions, renderSchema } from "./renderer/schema";

// Schemed URIs pass through; bare paths get canonicalized and wrapped as file://.
function normalizeSource(s: string): string {
  if (s.includes("://") || s.startsWith("data:")) {
    return s;
  }
  let abs: string;
  try {
    abs = realpathSync(s);
  } catch {
    abs = resolve(s);
  }
  return `file://${abs}`;
}

export interface CLIOptions {
  name: string;
  run: (source: string, options: RenderOptions) => Promise<unknown>;
}

export async function makeCLI(options: CLIOptions) {
  const shape = renderSchema.shape;
  const d = defaultRenderOptions;
  program
    .name(options.name)
    .argument("<source>", "file://, http(s)://, data: URI, or filesystem path")
    .option("-W, --width <number>", shape.width.description, `${d.width}`)
    .option("-H, --height <number>", shape.height.description, `${d.height}`)
    .option("-S, --screenshots <seconds>", shape.screenshots.description, "")
    .option("-f, --fps <number>", shape.fps.description, `${d.fps}`)
    .option("-t, --duration <number>", shape.duration.description, `${d.duration}`)
    .option("-o, --out-file <paths>", shape.outFiles.description, d.outFiles.join(","))
    .option("-a, --with-audio", shape.withAudio.description, d.withAudio)
    .option("-d, --deterministic", shape.deterministic.description, d.deterministic)
    .option("--disable-gpu", shape.disableGpu.description, d.disableGpu)
    .option("--disable-hw-codec", shape.disableHwCodec.description, d.disableHwCodec)
    .option("--ignore-certificate-errors", shape.ignoreCertificateErrors.description, d.ignoreCertificateErrors)
    .option("--window-tolerant", shape.windowTolerant.description, d.windowTolerant)
    .option("--window-timeout <number>", shape.windowTimeout.description, `${d.windowTimeout}`)
    .option("--headers <json>", shape.headers.description)
    .option("--allow-local-dirs <paths>", shape.allowLocalDirs.description, "")
    .option("--proxy <url>", shape.proxy.description)
    .action(async (source: string, opts) => {
      try {
        await options.run(normalizeSource(source), {
          width: noerr(parseNumber, d.width)(opts.width),
          height: noerr(parseNumber, d.height)(opts.height),
          fps: noerr(parseNumber, d.fps)(opts.fps),
          duration: noerr(parseNumber, d.duration)(opts.duration),
          outFiles: parseArray(parseString)(opts.outFile),
          withAudio: opts.withAudio ?? d.withAudio,
          deterministic: opts.deterministic ?? d.deterministic,
          disableGpu: opts.disableGpu ?? d.disableGpu,
          disableHwCodec: opts.disableHwCodec ?? d.disableHwCodec,
          ignoreCertificateErrors: opts.ignoreCertificateErrors ?? d.ignoreCertificateErrors,
          windowTolerant: opts.windowTolerant ?? d.windowTolerant,
          windowTimeout: noerr(parseNumber, d.windowTimeout)(opts.windowTimeout),
          screenshots: parseArray(parseNumber)(opts.screenshots),
          headers: opts.headers ? shape.headers.parse(JSON.parse(opts.headers)) : d.headers,
          allowLocalDirs: parseArray(parseString)(opts.allowLocalDirs),
          proxy: opts.proxy,
        });
      } catch (e) {
        logger.fatal(e);
      }
    });
  await program.parseAsync(pargs());
}

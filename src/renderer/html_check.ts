// Created by Autokaka (qq1909698494@gmail.com) on 2026/02/09.

import { lstat, realpath } from "node:fs/promises";
import { sep } from "node:path";
import { fileURLToPath } from "node:url";

const SUPPORTED_PROTOCOLS = ["file:", "http:", "https:", "data:"];
const SOURCE_PATTERN = /^(file:|https?:|data:)/;

// Only a single-link regular file whose real path lies in a dir is read, so no link leads out of the dirs.
export async function isAllowedFile(url: string, dirs: string[]): Promise<boolean> {
  const path = fileURLToPath(url);
  const stat = await lstat(path).catch(() => undefined);
  if (!stat?.isFile() || stat.nlink !== 1) {
    return false;
  }
  const real = await realpath(path);
  return dirs.some((dir) => real.startsWith(dir + sep));
}

export async function checkHTML(source: string, allowLocalDirs: string[]): Promise<void> {
  if (!SOURCE_PATTERN.test(source)) {
    const protocol = `${source.split(":")[0]}:`;
    const message = SUPPORTED_PROTOCOLS.includes(protocol)
      ? `unsupported protocol: ${protocol}, expected ${SUPPORTED_PROTOCOLS.join(", ")}`
      : `invalid source format, expected ${SUPPORTED_PROTOCOLS.join(", ")}`;
    throw new Error(message);
  }

  // file: sources are cheap to stat here; Electron would only surface a missing one as did-fail-load after spawn+warmup.
  if (source.startsWith("file:") && !(await isAllowedFile(source, allowLocalDirs))) {
    throw new Error(`source is not a regular file inside --allow-local-dirs: ${source}`);
  }
}

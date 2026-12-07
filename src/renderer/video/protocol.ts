// Created by Autokaka (qq1909698494@gmail.com) on 2026/05/18.

import { protocol } from "electron";
import { logger } from "../../base/logging";
import { FrameServer, type VideoMeta } from "./frame_server";

const TAG = "[FrameProtocol]";

// Scheme is registered alongside `pup` in renderer/protocol.ts (single call only).
const SCHEME = "pup-frame";

const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "*",
};

export interface FrameProtocol extends AsyncDisposable {
  closeSessions(): Promise<void>;
}

// Must be called after app is ready. Deterministic-only (real-time videos self-tick, no frame protocol).
export function useFrameProtocol(useInnerProxy: boolean): FrameProtocol {
  const fs = new FrameServer(useInnerProxy);
  protocol.handle(SCHEME, async (req) => {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(req.url);
    logger.debug(TAG, `${req.method} ${url.hostname}${url.search}`);
    try {
      let res: Response;
      switch (url.hostname) {
        case "open":
          res = jsonOk(
            await fs.open({
              src: url.searchParams.get("src") ?? "",
              fps: int(url, "fps", 30),
              dstW: int(url, "w", 0),
              dstH: int(url, "h", 0),
              fit: url.searchParams.get("fit") ?? undefined,
            }),
          );
          break;
        case "frame":
          // Paints drive the virtual clock, so stall on decode instead of handing back a black frame.
          res = rgbaOk((await fs.getFrame(url.searchParams.get("id") ?? "", int(url, "idx", 1))) ?? Buffer.alloc(0));
          break;
        case "stub":
          res = webmOk(await fs.stub(url.searchParams.get("src") ?? ""));
          break;
        case "close":
          await fs.close(url.searchParams.get("id") ?? "");
          res = new Response(null, { status: 204, headers: CORS_HEADERS });
          break;
        default:
          res = new Response(`unknown action: ${url.hostname}`, {
            status: 404,
            headers: CORS_HEADERS,
          });
      }
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      logger.error(TAG, `${url.hostname} failed${url.search}: ${msg}`);
      return new Response(msg, { status: 500, headers: CORS_HEADERS });
    }
  });
  return {
    closeSessions: () => fs.closeSessions(),
    [Symbol.asyncDispose]: async () => {
      protocol.unhandle(SCHEME);
      await fs.closeAll();
    },
  };
}

function jsonOk(meta: VideoMeta): Response {
  return new Response(JSON.stringify(meta), {
    headers: { ...CORS_HEADERS, "content-type": "application/json" },
  });
}

// Cached stub Buffer is shared across responses — copy so a consumer can't detach it.
function webmOk(bytes: Buffer): Response {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Response(copy.buffer as ArrayBuffer, {
    headers: {
      ...CORS_HEADERS,
      "content-type": "video/webm",
      "cache-control": "no-store",
    },
  });
}

// Raw RGBA pixels; the page wraps them in ImageData using meta.width/height it got from `open`.
function rgbaOk(bytes: Buffer): Response {
  if (bytes.byteLength === 0) {
    return new Response(null, { status: 410, headers: CORS_HEADERS });
  }
  // A snapshot's bytes belong to this request alone, so they go out without a copy.
  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      ...CORS_HEADERS,
      "content-type": "application/octet-stream",
      "cache-control": "no-store",
    },
  });
}

function int(url: URL, key: string, fallback: number): number {
  const v = url.searchParams.get(key);
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

// Created by Autokaka (qq1909698494@gmail.com) on 2026/09/02.

import type { Engine, Project, Renderer } from "pup-recorder/mighty-rs";
import type { VideoMeta } from "./frame_server";

export interface DecodeSessionOptions {
  engine: Engine;
  src: string;
  meta: VideoMeta;
}

// One mighty renderer per <video>, drawing the source at the served frame size.
export class DecodeSession {
  private readonly _inflight = new Set<Promise<unknown>>();
  private _closed = false;

  private constructor(
    readonly src: string,
    readonly meta: VideoMeta,
    private readonly _project: Project,
    private readonly _renderer: Renderer,
    private readonly _frames: number,
  ) {}

  static async open({ engine, src, meta }: DecodeSessionOptions): Promise<DecodeSession> {
    const { frameWidth: w, frameHeight: h, fps } = meta;
    const project = engine.createProject();
    const renderer = engine.createRenderer();
    try {
      project.value = {
        composition: { size: [w, h], fps, background: "#00000000" },
        timelines: [{ nodes: [{ type: "video", src, size: [w, h], position: [w / 2, h / 2], fit: "stretch" }] }],
      };
      await renderer.bindAudio(() => undefined);
      await renderer.setProject(project);
      return new DecodeSession(src, meta, project, renderer, (await project.plan()).frames);
    } catch (e) {
      renderer.free();
      project.free();
      throw e;
    }
  }

  // Paints pace the virtual clock, so a frame waits for its decode instead of painting black.
  getFrame(idx: number): Promise<Buffer | undefined> {
    if (this._closed) {
      return Promise.resolve(undefined);
    }
    if (idx > this._frames) {
      return Promise.resolve(Buffer.alloc(0));
    }
    const frame = this._renderer
      .snapshot({ frameIndex: Math.max(0, idx - 1) })
      .then(({ data }) => Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    const settled = frame.catch(() => undefined).finally(() => this._inflight.delete(settled));
    this._inflight.add(settled);
    return frame;
  }

  async close(): Promise<void> {
    this._closed = true;
    await Promise.all(this._inflight);
    this._renderer.free();
    this._project.free();
  }
}

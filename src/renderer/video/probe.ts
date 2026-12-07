// Created by Autokaka (qq1909698494@gmail.com) on 2026/05/18.

import type { Engine } from "pup-recorder/mighty-rs";

export interface ProbeResult {
  width: number;
  height: number;
  duration: number;
}

export async function probe(engine: Engine, src: string): Promise<ProbeResult> {
  using project = engine.createProject();
  project.value = { timelines: [{ nodes: [{ type: "video", src }] }] };
  const node = (await project.probe()).timelines?.[0]?.nodes?.[0];
  if (!node?.size) {
    throw new Error("probe: no video stream");
  }
  return { width: node.size[0], height: node.size[1], duration: node.duration ?? 0 };
}

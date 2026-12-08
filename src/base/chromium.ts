// Created by Autokaka (qq1909698494@gmail.com) on 2026/04/03.

import { platform } from "node:os";
import { pupLogLevel } from "./constants";
import { canIUseGPU } from "./hwaccel";

export interface ChromiumOptions {
  disableGpu: boolean;
  disableWebSecurity: boolean;
  ignoreCertificateErrors: boolean;
  proxy?: string;
}

export async function chromiumOptions({
  disableGpu,
  disableWebSecurity,
  ignoreCertificateErrors,
  proxy,
}: ChromiumOptions) {
  const opts = [
    // 容器沙箱
    "no-sandbox",
    "disable-dev-shm-usage",
    // 录制行为
    "disable-blink-features=AutomationControlled",
    "mute-audio",
    "autoplay-policy=no-user-gesture-required",
    "disable-extensions",
    "deny-permission-prompts",
    "use-mock-keychain",
    // 渲染
    "force-device-scale-factor=1",
    "force-color-profile=srgb",
    "ignore-gpu-blocklist",
    "use-gl=angle",
    "deterministic-mode",
    "enable-begin-frame-control",
    "disable-new-content-rendering-timeout",
    "run-all-compositor-stages-before-draw",
    "disable-threaded-animation",
    "disable-threaded-scrolling",
    "disable-checker-imaging",
    "disable-image-animation-resync",
    "enable-surface-synchronization",
    // https://github.com/puppeteer/puppeteer/issues/2410
    "font-render-hinting=none",
    // 资源控制
    "disable-background-networking",
    "js-flags=--max-old-space-size=512",
    "renderer-process-limit=1",
    "num-raster-threads=2",
    "disable-background-timer-throttling",
    "disable-renderer-backgrounding",
    "disable-backgrounding-occluded-windows",
    // 日志追踪
    "enable-logging=stderr",
  ];

  // Relax at the process level only alongside the window-level knob, so neither layer silently overrides the other.
  if (disableWebSecurity) {
    opts.push("disable-web-security");
  }
  if (ignoreCertificateErrors) {
    opts.push("ignore-certificate-errors");
  }
  if (proxy) {
    // <-loopback> drops Chromium's implicit localhost bypass, so loopback goes through the proxy too.
    opts.push(`proxy-server=${proxy}`, "proxy-bypass-list=<-loopback>");
  }

  if (pupLogLevel >= 3) {
    opts.push("log-level=0", "v=1");
  } else {
    opts.push("log-level=3");
  }

  const features = ["FontationBackend"];
  // disableGpu first: it short-circuits past the lazy probe, so a disabled pod never dlopens libcuda.
  const enableGpu = !disableGpu && canIUseGPU.value;
  if (!enableGpu) {
    opts.push("use-angle=swiftshader", "enable-unsafe-swiftshader");
  } else {
    opts.push("disable-gpu-sandbox", "enable-unsafe-webgpu");
    const plat = platform();
    if (plat === "darwin") {
      opts.push("use-angle=metal");
    } else if (plat === "win32") {
      opts.push("use-angle=d3d11");
    } else {
      opts.push("use-angle=vulkan", "disable-vulkan-surface");
      features.push("Vulkan");
    }
  }

  opts.push(`enable-features=${features.join(",")}`);
  return opts;
}

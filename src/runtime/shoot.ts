// Created by Autokaka (qq1909698494@gmail.com) on 2026/07/27.

import { AnimationHook } from "./animation";
import { installAudioShim } from "./audio/shim";
import { installHfHook } from "./hyperframes";
import { installTickHook } from "./tick";
import { installVideoHook } from "./video/hook";
import { installWindowFacade } from "./window";

if (window.self !== window.top) {
  installAudioShim();
  installWindowFacade();
  installHfHook();
  installTickHook((clock) => {
    const animations = new AnimationHook(clock);
    animations.install();
    return (ms) => animations.sync(ms);
  });
  installVideoHook();
}

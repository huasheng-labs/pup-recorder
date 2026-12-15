// Created by Autokaka (qq1909698494@gmail.com) on 2026/12/07.

interface AnimEntry {
  startMs: number;
  adopted: boolean;
  held: boolean;
  cssHeld: boolean;
}

export type Clock = () => number;

const AP = Animation.prototype;
const PLAY = AP.play;
const PAUSE = AP.pause;
const REVERSE = AP.reverse;
const UPDATE_RATE = AP.updatePlaybackRate;
const CURRENT_TIME = Object.getOwnPropertyDescriptor(AP, "currentTime")!;
const PLAYBACK_RATE = Object.getOwnPropertyDescriptor(AP, "playbackRate")!;
const PLAY_STATE = Object.getOwnPropertyDescriptor(AP, "playState")!;

// Adopted animations stay natively paused and are seeked off the virtual clock: an infinite compositor animation otherwise keeps viz free-running at RENDER_FPS, starving CDP evals.
export class AnimationHook {
  private readonly _entries = new WeakMap<Animation, AnimEntry>();

  constructor(private readonly _clock: Clock) {}

  // The page must see and steer adopted animations as if they ran natively, so its play/pause/seek/rate calls re-base the virtual schedule.
  install(): void {
    const hook = this;
    AP.play = function (this: Animation) {
      const s = hook._entries.get(this);
      if (!s?.adopted) {
        PLAY.call(this);
        return;
      }
      hook.resume(this, s);
    };
    AP.pause = function (this: Animation) {
      PAUSE.call(this);
      const s = hook._entries.get(this);
      if (s) {
        s.held = true;
      }
    };
    AP.reverse = function (this: Animation) {
      if (!hook._entries.get(this)?.adopted) {
        REVERSE.call(this);
        return;
      }
      this.playbackRate = -hook.rate(this);
      this.play();
    };
    AP.updatePlaybackRate = function (this: Animation, rate: number) {
      if (!hook._entries.get(this)?.adopted) {
        UPDATE_RATE.call(this, rate);
        return;
      }
      this.playbackRate = rate;
    };
    Object.defineProperty(AP, "currentTime", {
      configurable: true,
      get: CURRENT_TIME.get,
      set(this: Animation, t: CSSNumberish | null) {
        CURRENT_TIME.set!.call(this, t);
        hook.rebase(this);
      },
    });
    Object.defineProperty(AP, "playbackRate", {
      configurable: true,
      get: PLAYBACK_RATE.get,
      set(this: Animation, r: number) {
        PLAYBACK_RATE.set!.call(this, r);
        hook.rebase(this);
      },
    });
    Object.defineProperty(AP, "playState", {
      configurable: true,
      get(this: Animation) {
        const s = hook._entries.get(this);
        return s?.adopted && !s.held && !s.cssHeld ? "running" : PLAY_STATE.get!.call(this);
      },
    });
  }

  sync(ms: number): void {
    let anims: Animation[];
    try {
      anims = document.getAnimations();
    } catch {
      return;
    }
    for (const a of anims) {
      // Scroll/view-timeline animations are progress-based: they follow scroll position and reject ms currentTime.
      if (!(a.timeline instanceof DocumentTimeline)) {
        continue;
      }
      const state = PLAY_STATE.get!.call(a) as AnimationPlayState;
      if (state === "idle" || state === "finished") {
        this._entries.delete(a);
        continue;
      }
      const rate = this.rate(a);
      if (rate === 0) {
        continue;
      }
      let s = this._entries.get(a);
      if (!s) {
        s = { startMs: ms - this.time(a) / rate, adopted: state !== "paused", held: false, cssHeld: false };
        this._entries.set(a, s);
      } else if (!s.adopted && state !== "paused") {
        s.startMs = ms - this.time(a) / rate;
        s.adopted = true;
        s.held = false;
      }
      if (!s.adopted) {
        continue;
      }
      if (state !== "paused") {
        try {
          PAUSE.call(a);
        } catch {
          // Pause-rejecting states (e.g. mid-cancel) still accept currentTime writes below.
        }
      }
      s.cssHeld = this.cssPaused(a);
      if (s.held || s.cssHeld) {
        s.startMs = ms - this.time(a) / rate;
        continue;
      }
      const target = (ms - s.startMs) * rate;
      const end = this.endTime(a);
      // finish() seeks to the rate-appropriate boundary and applies fill mode; paused holds would misrender fill:none.
      if (rate > 0 ? end !== undefined && target >= end : target <= 0) {
        this._entries.delete(a);
        try {
          a.finish();
        } catch {
          // Infinite-duration reverse or detached effect: leave as-is.
        }
        continue;
      }
      CURRENT_TIME.set!.call(a, target);
    }
  }

  // Mirrors Animation.play(): auto-rewind at the boundary the playback direction runs into.
  private resume(a: Animation, s: AnimEntry): void {
    const rate = this.rate(a);
    let t = this.time(a);
    const end = this.endTime(a);
    if (rate > 0 ? t < 0 || (end !== undefined && t >= end) : rate < 0 && t <= 0) {
      if (rate < 0 && end === undefined) {
        // Native play raises the spec InvalidStateError for reversing an infinite effect.
        PLAY.call(a);
        return;
      }
      t = rate > 0 ? 0 : end!;
      CURRENT_TIME.set!.call(a, t);
    }
    s.held = false;
    if (rate !== 0) {
      s.startMs = this._clock() - t / rate;
    }
  }

  private rebase(a: Animation): void {
    const s = this._entries.get(a);
    const rate = this.rate(a);
    if (s?.adopted && rate !== 0) {
      s.startMs = this._clock() - this.time(a) / rate;
    }
  }

  private rate(a: Animation): number {
    return PLAYBACK_RATE.get!.call(a) as number;
  }

  private time(a: Animation): number {
    const t = CURRENT_TIME.get!.call(a);
    return typeof t === "number" ? t : 0;
  }

  private endTime(a: Animation): number | undefined {
    try {
      const t = a.effect?.getComputedTiming().endTime;
      return typeof t === "number" && Number.isFinite(t) ? t : undefined;
    } catch {
      // Detached/foreign effects have no timing; treat as unbounded.
      return undefined;
    }
  }

  // Script control makes CSS animation-play-state inert per spec, and adoption is script control, so the property is honoured here.
  private cssPaused(a: Animation): boolean {
    if (!(a instanceof CSSAnimation)) {
      return false;
    }
    const effect = a.effect as KeyframeEffect | null;
    const target = effect?.target;
    if (!target) {
      return false;
    }
    const cs = getComputedStyle(target, effect.pseudoElement);
    const idx = cs.animationName
      .split(",")
      .map((n) => n.trim())
      .indexOf(a.animationName);
    if (idx < 0) {
      return false;
    }
    const states = cs.animationPlayState.split(",");
    return states[idx % states.length]!.trim() === "paused";
  }
}

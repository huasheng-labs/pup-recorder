import { AnimationHook } from "./animation";

declare global {
  interface Window {
    __pup_tick__?: { process: (ms: number) => void };
  }
}

interface Timer {
  type: "timeout" | "interval";
  cb: TimerHandler;
  args: unknown[];
  delay: number;
  next: number;
  level: number;
}

interface FrameEntry {
  id: number;
  cb: FrameRequestCallback;
}

interface IdleEntry {
  id: number;
  cb: IdleRequestCallback;
}

// Smallest step that keeps successive clock reads strictly increasing, so busy-wait loops on performance.now() terminate.
const NOW_STEP_MS = 0.001;
const IDLE_BUDGET_MS = 16;
// HTML timer initialization steps: beyond this nesting level a timeout below 4ms is clamped to 4ms.
const MAX_NESTING = 5;
const NESTED_MIN_DELAY_MS = 4;

export function installTickHook(): void {
  if (window.__pup_tick__) {
    return;
  }

  const REAL_DATE = Date;
  const dateOrigin = REAL_DATE.now();
  let origin: number | undefined;
  let currMs = 0;
  let lastNow = 0;
  let rafQueue: FrameEntry[] = [];
  let idleQueue: IdleEntry[] = [];
  const timers = new Map<number, Timer>();
  let nesting = 0;
  let nextId = 1;
  const now = () => {
    lastNow = Math.max(currMs, lastNow + NOW_STEP_MS);
    return lastNow;
  };

  function FakeDate(this: unknown, ...args: unknown[]): Date | string {
    if (!(this instanceof FakeDate)) {
      return new REAL_DATE(dateOrigin + currMs).toString();
    }
    return args.length
      ? new (Function.prototype.bind.apply(REAL_DATE, [null, ...args]))()
      : new REAL_DATE(dateOrigin + now());
  }
  FakeDate.prototype = REAL_DATE.prototype;
  FakeDate.now = () => Math.floor(dateOrigin + now());
  FakeDate.parse = REAL_DATE.parse;
  FakeDate.UTC = REAL_DATE.UTC;
  (window as unknown as { Date: unknown }).Date = FakeDate;
  performance.now = now;
  Object.defineProperty(document.timeline, "currentTime", { configurable: true, get: () => currMs });

  window.requestAnimationFrame = (cb) => {
    const id = nextId++;
    rafQueue.push({ id, cb });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafQueue = rafQueue.filter((r) => r.id !== id);
  };
  window.requestIdleCallback = (cb) => {
    const id = nextId++;
    idleQueue.push({ id, cb });
    return id;
  };
  window.cancelIdleCallback = (id) => {
    idleQueue = idleQueue.filter((r) => r.id !== id);
  };
  function schedule(type: Timer["type"], cb: TimerHandler, delay: number, args: unknown[]): number {
    const id = nextId++;
    const d = nesting > MAX_NESTING ? Math.max(delay, NESTED_MIN_DELAY_MS) : delay;
    timers.set(id, { type, cb, args, delay: d, next: currMs + d, level: nesting + 1 });
    return id;
  }
  (window as unknown as { setTimeout: unknown }).setTimeout = (cb: TimerHandler, delay?: number, ...args: unknown[]) =>
    schedule("timeout", cb, delay || 0, args);
  (window as unknown as { setInterval: unknown }).setInterval = (
    cb: TimerHandler,
    delay?: number,
    ...args: unknown[]
  ) => schedule("interval", cb, Math.max(delay || 0, 1), args);
  const clear = (id: unknown) => {
    if (typeof id === "number") {
      timers.delete(id);
    }
  };
  window.clearTimeout = clear;
  window.clearInterval = clear;

  function invoke(fn: () => void) {
    try {
      fn();
    } catch (e) {
      // Callbacks stay isolated like native tasks; reportError takes the native uncaught path (console + window.onerror).
      reportError(e);
    }
  }

  // Fires due timers one at a time in due order, each at its own due time, re-reading the table so clears and new timers take effect like native tasks.
  function runTimers(untilMs: number) {
    for (;;) {
      let id = 0;
      let t: Timer | undefined;
      for (const [k, c] of timers) {
        if (c.next <= untilMs && (!t || c.next < t.next)) {
          id = k;
          t = c;
        }
      }
      if (!t) {
        return;
      }
      currMs = Math.max(currMs, t.next);
      timers.delete(id);
      if (t.type === "interval") {
        if (t.level > MAX_NESTING) {
          t.delay = Math.max(t.delay, NESTED_MIN_DELAY_MS);
        }
        t.next += t.delay;
        timers.set(id, t);
      }
      const { cb, args } = t;
      nesting = t.level;
      t.level++;
      // String timer handler runs as page script in global scope (HTML spec); Function ctor matches that, avoids eval.
      invoke(typeof cb === "string" ? () => new Function(cb)() : () => cb(...args));
      nesting = 0;
    }
  }

  const animations = new AnimationHook(() => currMs);
  animations.install();

  function process(timestampMs: number) {
    // A frame attached mid-capture starts its own clock at zero, like a native document's time origin.
    origin ??= timestampMs;
    const ms = timestampMs - origin;
    runTimers(ms);
    currMs = ms;
    for (const r of rafQueue.splice(0)) {
      invoke(() => r.cb(currMs));
    }
    const deadline = currMs + IDLE_BUDGET_MS;
    const idle: IdleDeadline = { didTimeout: false, timeRemaining: () => Math.max(0, deadline - now()) };
    for (const r of idleQueue.splice(0)) {
      invoke(() => r.cb(idle));
    }
    animations.sync(currMs);
  }

  window.__pup_tick__ = { process };
}

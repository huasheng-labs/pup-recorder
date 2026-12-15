import type { Clock } from "./animation";

interface Tick {
  process: (timestampMs: number, epochMs: number) => void;
}

declare global {
  var __pup_tick__: Tick | undefined;
}

type FrameHook = (ms: number) => void;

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

// A worker runs this too, so it patches only globals a worker has as well, and frame-only parts where they exist.
export function installTickHook(hookFrames?: (clock: Clock) => FrameHook): void {
  if (globalThis.__pup_tick__) {
    return;
  }

  const REAL_DATE = Date;
  let dateOrigin = REAL_DATE.now();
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
  performance.now = now;
  if (typeof document !== "undefined") {
    Object.defineProperty(document.timeline, "currentTime", { configurable: true, get: () => currMs });
  }

  globalThis.requestAnimationFrame = (cb) => {
    const id = nextId++;
    rafQueue.push({ id, cb });
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    rafQueue = rafQueue.filter((r) => r.id !== id);
  };
  // A worker has no idle callbacks, and a page feature-detecting them there must not find ours.
  if ("requestIdleCallback" in globalThis) {
    globalThis.requestIdleCallback = (cb) => {
      const id = nextId++;
      idleQueue.push({ id, cb });
      return id;
    };
    globalThis.cancelIdleCallback = (id) => {
      idleQueue = idleQueue.filter((r) => r.id !== id);
    };
  }
  function schedule(type: Timer["type"], cb: TimerHandler, delay: number, args: unknown[]): number {
    const id = nextId++;
    const d = nesting > MAX_NESTING ? Math.max(delay, NESTED_MIN_DELAY_MS) : delay;
    timers.set(id, { type, cb, args, delay: d, next: currMs + d, level: nesting + 1 });
    return id;
  }
  const clear = (id: unknown) => {
    if (typeof id === "number") {
      timers.delete(id);
    }
  };
  // A plain function is no DateConstructor, and the timer types merge the DOM's and Node's overloads.
  Object.assign(globalThis, {
    Date: FakeDate,
    setTimeout: (cb: TimerHandler, delay?: number, ...args: unknown[]) => schedule("timeout", cb, delay || 0, args),
    setInterval: (cb: TimerHandler, delay?: number, ...args: unknown[]) =>
      schedule("interval", cb, Math.max(delay || 0, 1), args),
    clearTimeout: clear,
    clearInterval: clear,
  });

  function invoke(fn: () => void) {
    try {
      fn();
    } catch (e) {
      // Callbacks stay isolated like native tasks; reportError takes the native uncaught path (console + onerror).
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

  function process(timestampMs: number, epochMs: number) {
    // A frame or worker attached mid-capture starts its own clock at zero, like a native time origin.
    origin ??= timestampMs;
    // Date is one wall clock across every frame and worker, while each one's performance.now() counts from its origin.
    dateOrigin = epochMs + origin;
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
    onFrame?.(currMs);
  }

  const onFrame = hookFrames?.(() => currMs);
  globalThis.__pup_tick__ = { process };
}

import { it } from "vitest";
import { BlinkDetector } from "../src/detectors/BlinkDetector";
import { HeadPoseDetector } from "../src/detectors/HeadPoseDetector";
import { MouthDetector } from "../src/detectors/MouthDetector";
import { SmileDetector } from "../src/detectors/SmileDetector";
import type { FaceAnalysis } from "../src/types/analysis.types";
import { analysis } from "../tests/detectors/sequences";

/**
 * Gesture responsiveness: how many times a person has to repeat a natural
 * gesture before the detector confirms it, and how long that takes.
 *
 * Signals follow what MediaPipe FaceLandmarker reports on a phone (blink and
 * smile blendshapes, `jawOpen`, yaw in degrees) with per-frame noise. Each
 * gesture is sampled at 10, 15 and 30 fps with a random phase, so the camera
 * frames land anywhere in the movement. A run performs the gesture up to
 * `MAX_ATTEMPTS` times, with a rest between repetitions, and stops at the
 * first event. Nothing here comes from recorded faces. Run with `npm run bench`.
 */

const RUNS = 200;
const MAX_ATTEMPTS = 5;
const REST_MS = 700;
const FPS = [10, 15, 30] as const;

/** Deterministic RNG (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 0 → 1 → 0 bump over `[0, duration]`: `rise` ms up, hold, `fall` ms down. */
function bump(t: number, duration: number, rise: number, fall: number): number {
  if (t <= 0 || t >= duration) return 0;
  if (t < rise) return 0.5 - 0.5 * Math.cos((Math.PI * t) / rise);
  if (t > duration - fall) return 0.5 - 0.5 * Math.cos((Math.PI * (duration - t)) / fall);
  return 1;
}

/** Per-repetition variation of a natural gesture: nobody repeats a movement exactly. */
interface Variation {
  /** Duration factor (0.75–1.25). */
  readonly dur: number;
  /** Amplitude factor (0.85–1.1). */
  readonly amp: number;
}

const REST: Variation = { dur: 1, amp: 1 };

interface Gesture {
  readonly name: string;
  /** Gesture length in ms (one repetition). */
  readonly duration: number;
  /** Signal at `t` ms into a repetition (`null` = at rest). */
  readonly frame: (t: number | null, ts: number, noise: () => number, v: Variation) => FaceAnalysis;
  readonly detector: () => { update: (input: FaceAnalysis, ts: number) => { event: unknown } };
}

const eyes = (openness: number) => ({ openness, averageEar: null, source: "blendshapes" as const });

/** Natural blink: `closeMs` fully closed-ish, eyes at `open` openness the rest of the time. */
function blink(name: string, open: number, durationMs: number, depth: number): Gesture {
  return {
    name,
    duration: durationMs,
    frame: (t, ts, n, v) => {
      const d = durationMs * v.dur;
      const closing = t === null ? 0 : bump(t, d, d * 0.4, d * 0.6) * Math.min(1, v.amp);
      const value = open - (open - depth) * closing + 0.04 * n();
      return analysis(ts, { eyes: eyes(Math.min(1, Math.max(0, value))) });
    },
    detector: () => new BlinkDetector(),
  };
}

const GESTURES: readonly Gesture[] = [
  blink("blink 150 ms (eyes 0.85)", 0.85, 150, 0.1),
  blink("blink 250 ms (eyes 0.85)", 0.85, 250, 0.1),
  blink("blink 200 ms, looking down (eyes 0.55)", 0.55, 200, 0.08),
  {
    name: "open-mouth (jawOpen 0.45, 600 ms)",
    duration: 600,
    frame: (t, ts, n, x) => {
      const v = 0.04 + 0.41 * x.amp * (t === null ? 0 : bump(t, 600 * x.dur, 200, 200)) + 0.02 * n();
      return analysis(ts, { mouth: { openness: Math.max(0, v), mar: null, openSource: "blendshapes" } });
    },
    detector: () => new MouthDetector(),
  },
  {
    name: "smile (score 0.6, 700 ms)",
    duration: 700,
    frame: (t, ts, n, x) => {
      const v = 0.12 + 0.48 * x.amp * (t === null ? 0 : bump(t, 700 * x.dur, 250, 250)) + 0.03 * n();
      return analysis(ts, { mouth: { smileScore: Math.max(0, v), smileSource: "blendshapes" } });
    },
    detector: () => new SmileDetector(),
  },
  {
    name: "turn-left (yaw 28°, 700 ms)",
    duration: 700,
    frame: (t, ts, n, x) => {
      const yaw = -28 * x.amp * (t === null ? 0 : bump(t, 700 * x.dur, 250, 250)) + 1.5 * n();
      return analysis(ts, { headPose: { yaw } });
    },
    detector: () => new HeadPoseDetector({ movements: ["turn-left"] }),
  },
  turn("turn-left, short turn (yaw 20°, 600 ms)", -20, 600, 0, 1.5),
  turn("turn-right, camera off to the side (rest yaw -12°, turn 25°)", 25, 700, -12, 1.5),
  turn("turn-left, camera off to the side (rest yaw -12°, turn 25°)", -25, 700, -12, 1.5),
  turn("turn-right, noisy landmarks (face-api, ±4°, yaw 25°)", 25, 700, 0, 4),
];

/** Head turn of `amplitude` degrees around a resting yaw of `restYaw`. */
function turn(name: string, amplitude: number, durationMs: number, restYaw: number, noiseDeg: number): Gesture {
  return {
    name,
    duration: durationMs,
    frame: (t, ts, n, x) => {
      const yaw = restYaw + amplitude * x.amp * (t === null ? 0 : bump(t, durationMs * x.dur, 250, 250)) + noiseDeg * n();
      return analysis(ts, { headPose: { yaw } });
    },
    detector: () => new HeadPoseDetector({ movements: [amplitude < 0 ? "turn-left" : "turn-right"] }),
  };
}

interface Outcome {
  readonly attempts: number | null;
  readonly latencyMs: number | null;
}

function run(g: Gesture, fps: number, seed: number): Outcome {
  const rnd = seeded(seed);
  const noise = () => rnd() * 2 - 1;
  const dt = 1000 / fps;
  const detector = g.detector();
  // Random phase: the first camera frame lands anywhere within one frame period.
  let ts = 1000 + rnd() * dt;
  const restUntil = (end: number) => {
    for (; ts < end; ts += dt) if (detector.update(g.frame(null, ts, noise, REST), ts).event) return true;
    return false;
  };
  if (restUntil(1000 + REST_MS)) return { attempts: 0, latencyMs: null };
  const firstStart = ts;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const start = ts;
    const v: Variation = { dur: 0.75 + 0.5 * rnd(), amp: 0.85 + 0.25 * rnd() };
    for (; ts < start + g.duration * v.dur; ts += dt) {
      if (detector.update(g.frame(ts - start, ts, noise, v), ts).event) return { attempts: attempt, latencyMs: ts - firstStart };
    }
    for (const end = ts + REST_MS; ts < end; ts += dt) {
      if (detector.update(g.frame(null, ts, noise, REST), ts).event) return { attempts: attempt, latencyMs: ts - firstStart };
    }
  }
  return { attempts: null, latencyMs: null };
}

/** False events with the face at rest (eyes open, mouth closed, head still) for 60 s. */
function falsePositives(g: Gesture, fps: number, seed: number): number {
  const rnd = seeded(seed);
  const noise = () => rnd() * 2 - 1;
  const detector = g.detector();
  let count = 0;
  for (let ts = 0; ts < 60_000; ts += 1000 / fps) if (detector.update(g.frame(null, ts, noise, REST), ts).event) count += 1;
  return count;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[Math.floor(s.length / 2)] as number) : NaN;
};

it("gesture responsiveness", () => {
  const rows: string[] = ["| Gesture | fps | 1st try | Mean attempts | Not detected (5 tries) | Median latency | False events / 60 s at rest |", "|---|---:|---:|---:|---:|---:|---:|"];
  for (const g of GESTURES) {
    for (const fps of FPS) {
      const outcomes = Array.from({ length: RUNS }, (_, i) => run(g, fps, 1 + i));
      const done = outcomes.filter((o) => o.attempts !== null && o.attempts > 0);
      const first = done.filter((o) => o.attempts === 1).length;
      const meanAttempts = done.reduce((s, o) => s + (o.attempts ?? 0), 0) / (done.length || 1);
      const missed = outcomes.length - done.length;
      const latency = median(done.map((o) => o.latencyMs ?? 0));
      const fp = falsePositives(g, fps, 99);
      rows.push(
        `| ${g.name} | ${fps} | ${Math.round((first / RUNS) * 100)}% | ${done.length ? meanAttempts.toFixed(2) : "—"} | ${Math.round((missed / RUNS) * 100)}% | ${Number.isFinite(latency) ? `${Math.round(latency)} ms` : "—"} | ${fp} |`,
      );
    }
  }
  console.info(rows.join("\n"));
});

/**
 * Coming back from a turn to one side must not count as a turn to the other
 * side: hold `from`° for 600 ms, come back to 0° in `returnMs`, rest 1.5 s.
 */
it("no false turn when coming back from the opposite side", () => {
  const rows: string[] = ["| Scenario | fps | False turn-right events / 200 runs |", "|---|---:|---:|"];
  for (const [from, returnMs] of [[-28, 250], [-28, 600], [-40, 400]] as const) {
    for (const fps of FPS) {
      let falseEvents = 0;
      for (let i = 0; i < RUNS; i += 1) {
        const rnd = seeded(500 + i);
        const n = () => rnd() * 2 - 1;
        const detector = new HeadPoseDetector({ movements: ["turn-right"] });
        for (let ts = rnd() * (1000 / fps); ts < 2400; ts += 1000 / fps) {
          const t = ts - 600;
          const k = t <= 0 ? 1 : t >= returnMs ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * t) / returnMs);
          if (detector.update(analysis(ts, { headPose: { yaw: from * k + 1.5 * n() } }), ts).event) falseEvents += 1;
        }
      }
      rows.push(`| from ${from}° back to 0° in ${returnMs} ms | ${fps} | ${falseEvents} |`);
    }
  }
  console.info(rows.join("\n"));
});

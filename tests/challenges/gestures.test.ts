import { describe, expect, it } from "vitest";
import { CHALLENGE_FACTORIES, CHALLENGE_TYPES } from "../../src/challenges";
import type { FaceAnalysis } from "../../src/types/analysis.types";
import type { ChallengeStep, ChallengeType } from "../../src/types/challenge.types";
import { analysis } from "../detectors/sequences";
import { seeded } from "./frames";

/**
 * Each challenge must complete when its gesture is performed once, naturally,
 * at the frame rates a phone actually delivers. Signals follow MediaPipe
 * blendshapes / head pose: a smooth movement of a few hundred ms.
 */

/** Smooth 0 → 1 → 0 over `duration` ms (`rise` ms up and down). */
function bump(t: number, duration: number, rise: number): number {
  if (t <= 0 || t >= duration) return 0;
  if (t < rise) return 0.5 - 0.5 * Math.cos((Math.PI * t) / rise);
  if (t > duration - rise) return 0.5 - 0.5 * Math.cos((Math.PI * (duration - t)) / rise);
  return 1;
}

const eyes = (openness: number) => ({ source: "blendshapes" as const, openness, averageEar: null });

/** One natural gesture: `amount` is 0 at rest and 1 at the gesture's peak. */
const GESTURE: Record<ChallengeType, { duration: number; rise: number; frame: (amount: number, ts: number) => FaceAnalysis }> = {
  // 180 ms blink, eyes 0.85 open → 0.1.
  blink: { duration: 180, rise: 70, frame: (a, ts) => analysis(ts, { eyes: eyes(0.85 - 0.75 * a) }) },
  "open-mouth": {
    duration: 500,
    rise: 180,
    frame: (a, ts) => analysis(ts, { mouth: { openness: 0.04 + 0.4 * a, mar: null, openSource: "blendshapes" } }),
  },
  smile: { duration: 550, rise: 200, frame: (a, ts) => analysis(ts, { mouth: { smileScore: 0.1 + 0.5 * a, smileSource: "blendshapes" } }) },
  "turn-left": { duration: 600, rise: 220, frame: (a, ts) => analysis(ts, { headPose: { yaw: -27 * a } }) },
  "turn-right": { duration: 600, rise: 220, frame: (a, ts) => analysis(ts, { headPose: { yaw: 27 * a } }) },
};

function perform(type: ChallengeType, fps: number, phase = 0): ChallengeStep[] {
  const g = GESTURE[type];
  const challenge = CHALLENGE_FACTORIES[type]({});
  const dt = 1000 / fps;
  const steps: ChallengeStep[] = [];
  const start = 500 + phase * dt;
  for (let ts = phase * dt; ts < start + g.duration + 500; ts += dt) {
    steps.push(challenge.update(g.frame(bump(ts - start, g.duration, g.rise), ts), ts));
  }
  return steps;
}

describe.each(CHALLENGE_TYPES.map((t) => [t]))("%s performed once", (type) => {
  it.each([10, 15, 30])("completes at %d fps, whatever the frame phase", (fps) => {
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const done = perform(type, fps, phase).filter((s) => s.completed);
      expect(done, `phase ${phase}`).toHaveLength(1);
    }
  });

  it("shows progress before it completes", () => {
    const steps = perform(type, 30);
    const doneAt = steps.findIndex((s) => s.completed);
    const before = steps.slice(0, doneAt).map((s) => s.progress);
    expect(Math.max(...before)).toBeGreaterThan(0.3);
    expect(Math.max(...before)).toBeLessThan(1);
  });

  it("does not complete at rest with noise", () => {
    const g = GESTURE[type];
    const random = seeded(3);
    const challenge = CHALLENGE_FACTORIES[type]({});
    let completed = false;
    for (let i = 0; i < 900; i++) {
      // ±8% of the gesture amplitude, every frame (30 fps, 30 s).
      const ts = i * 33;
      completed ||= challenge.update(g.frame(Math.max(0, 0.16 * (random() - 0.5)), ts), ts).completed;
    }
    expect(completed).toBe(false);
  });
});

describe("held gestures", () => {
  it("do not complete on a 1-frame spike", () => {
    for (const type of ["open-mouth", "smile", "turn-left", "turn-right"] as const) {
      const challenge = CHALLENGE_FACTORIES[type]({});
      const amounts = [0, 0, 0, 0, 1, 0, 0, 0, 0];
      const done = amounts.some((a, i) => challenge.update(GESTURE[type].frame(a, i * 33), i * 33).completed);
      expect(done, type).toBe(false);
    }
  });
});

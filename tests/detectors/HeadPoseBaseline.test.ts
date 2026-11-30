import { describe, expect, it } from "vitest";
import { TurnLeftChallenge } from "../../src/challenges/TurnLeftChallenge";
import { TurnRightChallenge } from "../../src/challenges/TurnRightChallenge";
import { HeadPoseDetector } from "../../src/detectors";
import type { HeadPoseDetectorResult } from "../../src/detectors";
import type { ChallengeStep } from "../../src/types/challenge.types";
import { analysis, feed, repeat } from "./sequences";

const yawFrames = (detector: HeadPoseDetector, values: number[]) =>
  feed(values, (v, ts) => analysis(ts, { headPose: { yaw: v } }), (input, ts) => detector.update(input, ts));
const directions = (results: HeadPoseDetectorResult[]) => results.flatMap((r) => r.events.map((e) => e.direction));
/** Linear ramp from `from` to `to` in `n` frames. */
const ramp = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);

describe("HeadPoseDetector — adaptive baseline", () => {
  it.each([
    ["turn-right", 25],
    ["turn-left", -25],
  ] as const)("detects %s when the camera is off to the side (resting yaw -12°)", (direction, turn) => {
    const results = yawFrames(new HeadPoseDetector({ movements: [direction] }), [...repeat(-12, 8), ...repeat(-12 + turn, 10)]);
    expect(directions(results)).toEqual([direction]);
    expect(results.at(-1)?.baseline?.yaw).toBeCloseTo(-12, 0);
  });

  it("the absolute baseline keeps the old behaviour (a side camera blocks one direction)", () => {
    const results = yawFrames(new HeadPoseDetector({ movements: ["turn-right"], baseline: "absolute" }), [...repeat(-12, 8), ...repeat(13, 10)]);
    expect(directions(results)).toEqual([]);
    expect(results.at(-1)?.baseline).toEqual({ yaw: 0, pitch: 0, roll: 0 });
  });

  it("bounds the baseline by maxBaselineOffset", () => {
    const results = yawFrames(new HeadPoseDetector({ movements: ["turn-left"], maxBaselineOffset: 5 }), repeat(30, 30));
    expect(results.at(-1)?.baseline?.yaw).toBe(5);
    expect(results.at(-1)?.relative?.yaw).toBeCloseTo(25, 0);
  });

  it("coming back from a left turn does not count as a right turn", () => {
    const back = [...repeat(-30, 12), ...ramp(-30, 0, 8), ...repeat(0, 30)];
    expect(directions(yawFrames(new HeadPoseDetector({ movements: ["turn-right"] }), back))).toEqual([]);
  });

  it("re-centers on the new resting pose after a turn, then detects the other side", () => {
    const values = [...repeat(-30, 12), ...ramp(-30, 0, 6), ...repeat(0, 20), ...repeat(25, 10)];
    expect(directions(yawFrames(new HeadPoseDetector({ movements: ["turn-right"] }), values))).toEqual(["turn-right"]);
  });

  it("a head swinging through the rest zone does not arm the movement", () => {
    // Fast swings left ↔ right (never still at rest), staying below the threshold on the right.
    const swing = Array.from({ length: 40 }, (_, i) => (i % 4 < 2 ? -25 : 12));
    expect(directions(yawFrames(new HeadPoseDetector({ movements: ["turn-right"] }), swing))).toEqual([]);
  });

  it("reports whether the head is still", () => {
    const detector = new HeadPoseDetector({ movements: ["turn-left"] });
    const results = yawFrames(detector, [...repeat(0, 6), ...ramp(0, -30, 4)]);
    expect(results[5]?.still).toBe(true);
    expect(results.at(-1)?.still).toBe(false);
  });

  it("validates the baseline options", () => {
    // @ts-expect-error unknown baseline
    expect(() => new HeadPoseDetector({ baseline: "auto" })).toThrow(RangeError);
    expect(() => new HeadPoseDetector({ maxBaselineOffset: -1 })).toThrow(RangeError);
  });
});

describe("Head movement challenges — hints", () => {
  const steps = (challenge: TurnLeftChallenge | TurnRightChallenge, values: number[]): ChallengeStep[] =>
    feed(values, (v, ts) => analysis(ts, { headPose: { yaw: v } }), (input, ts) => challenge.update(input, ts));

  it("keep-turning while the head moves the right way but not far enough", () => {
    const result = steps(new TurnLeftChallenge(), [...repeat(0, 6), ...repeat(-12, 10)]);
    expect(result.at(-1)?.hint).toBe("keep-turning");
    expect(result.at(-1)?.completed).toBe(false);
  });

  it("wrong-direction when the head turns to the other side", () => {
    const result = steps(new TurnLeftChallenge(), [...repeat(0, 6), ...repeat(25, 12)]);
    expect(result.some((s) => s.completed)).toBe(false);
    expect(result.at(-1)?.hint).toBe("wrong-direction");
  });

  it("look-straight while the head keeps moving and the movement cannot start", () => {
    const wobble = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? -10 : 10));
    const result = steps(new TurnRightChallenge(), wobble);
    expect(result.at(-1)?.hint).toBe("look-straight");
  });

  it("no hint at rest, and none on the completing frame", () => {
    const result = steps(new TurnRightChallenge(), [...repeat(0, 6), ...repeat(30, 10)]);
    expect(result[5]?.hint).toBeNull();
    const done = result.find((s) => s.completed);
    expect(done?.hint).toBeNull();
  });
});

describe("Expression challenges — hints", () => {
  it("open-wider while the mouth opens but not enough, relax-face when it starts open", async () => {
    const { OpenMouthChallenge } = await import("../../src/challenges/OpenMouthChallenge");
    const mouth = (openness: number, ts: number) => analysis(ts, { mouth: { openness, mar: null, openSource: "blendshapes" } });
    const c1 = new OpenMouthChallenge();
    const opening = feed([...repeat(0.02, 6), ...repeat(0.28, 15)], mouth, (input, ts) => c1.update(input, ts));
    expect(opening.some((s) => s.completed)).toBe(false);
    expect(opening.at(-1)?.hint).toBe("open-wider");
    const c2 = new OpenMouthChallenge();
    const alreadyOpen = feed(repeat(0.9, 30), mouth, (input, ts) => c2.update(input, ts));
    expect(alreadyOpen.at(-1)?.hint).toBe("relax-face");
  });
});

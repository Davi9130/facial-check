import { describe, expect, it } from "vitest";
import { BlinkDetector } from "../../src/detectors";
import { FaceAnalyzer } from "../../src/analysis";
import { syntheticFace } from "../analysis/syntheticFace";
import { analysis, events, feed, FRAME_MS, repeat } from "./sequences";

const OPEN = 0.3;
const CLOSED = 0.08;
const ear = (v: number, ts: number) => analysis(ts, { eyes: { averageEar: v } });

function run(detector: BlinkDetector, values: number[]) {
  return feed(values, ear, (input, ts) => detector.update(input, ts));
}

describe("BlinkDetector", () => {
  it("detects an open → closed → open blink using EAR", () => {
    const results = run(new BlinkDetector(), [...repeat(OPEN, 5), ...repeat(CLOSED, 3), ...repeat(OPEN, 5)]);
    const found = events(results);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ type: "blink", metric: "ear" });
    expect(found[0]?.peak).toBeLessThan(0.2);
    expect(found[0]?.confidence).toBeGreaterThan(0.3);
    expect(found[0]?.confidence).toBeLessThanOrEqual(1);
    expect(found[0]?.frames).toBeGreaterThanOrEqual(2);
    expect(results.at(-1)?.count).toBe(1);
  });

  it("counts consecutive blinks", () => {
    const blink = [...repeat(CLOSED, 3), ...repeat(OPEN, 4)];
    const results = run(new BlinkDetector(), [...repeat(OPEN, 4), ...blink, ...blink, ...blink]);
    expect(events(results)).toHaveLength(3);
  });

  // A blink lasts 100–300 ms: at 10 fps the camera may catch a single closed frame.
  it.each([
    ["10 fps", 100],
    ["30 fps", 33],
  ])("one short blink with a single closed frame completes (%s)", (_name, frameMs) => {
    const detector = new BlinkDetector();
    const values = [...repeat(OPEN, 5), CLOSED, ...repeat(OPEN, 3)];
    const results = values.map((v, i) => detector.update(ear(v, i * frameMs), i * frameMs));
    expect(events(results)).toHaveLength(1);
    expect(events(results)[0]?.frames).toBe(1);
    // Confirmed by the first open frame after the closed one.
    expect(results[6]?.event).not.toBeNull();
  });

  it.each([
    ["10 fps", 100],
    ["30 fps", 33],
  ])("one short blink with a single closed frame completes with blendshapes (%s)", (_name, frameMs) => {
    const detector = new BlinkDetector();
    const values = [...repeat(0.85, 5), 0.3, ...repeat(0.85, 3)];
    const results = values.map((v, i) =>
      detector.update(analysis(i * frameMs, { eyes: { source: "blendshapes", openness: v, averageEar: null } }), i * frameMs),
    );
    expect(events(results)).toEqual([expect.objectContaining({ metric: "openness", frames: 1 })]);
  });

  it("detects a blink when the open eyes already read as half closed (looking down at a phone)", () => {
    const blendshapes = (v: number, ts: number) => analysis(ts, { eyes: { source: "blendshapes", openness: v, averageEar: null } });
    const values = [...repeat(0.5, 8), 0.12, ...repeat(0.5, 3)];
    const detector = new BlinkDetector();
    expect(events(feed(values, blendshapes, (input, ts) => detector.update(input, ts)))).toHaveLength(1);
    expect(detector.openEyeLevel).toBeCloseTo(0.5, 1);
    // Fixed thresholds never see these eyes as open, so the blink is missed.
    const absolute = new BlinkDetector({ thresholdMode: "absolute" });
    expect(events(feed(values, blendshapes, (input, ts) => absolute.update(input, ts)))).toHaveLength(0);
  });

  it("does not fire with the eyes open and noisy, including 1-frame dips", () => {
    let seed = 42;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    // 60 s at 30 fps: openness 0.85 ± 0.1, plus a 1-frame dip to 0.62 every ~2 s.
    const values = Array.from({ length: 1800 }, (_, i) => (i % 60 === 30 ? 0.62 : 0.85 + 0.2 * (random() - 0.5)));
    const detector = new BlinkDetector();
    const results = feed(
      values,
      (v, ts) => analysis(ts, { eyes: { source: "blendshapes", openness: v, averageEar: null } }),
      (input, ts) => detector.update(input, ts),
    );
    expect(events(results)).toHaveLength(0);
  });

  it("does not fire with noisy EAR on open eyes", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const values = Array.from({ length: 900 }, () => OPEN + 0.05 * (random() - 0.5));
    expect(events(run(new BlinkDetector(), values))).toHaveLength(0);
  });

  it("does not fire on a half closure (inside the hysteresis band)", () => {
    const results = run(new BlinkDetector(), [...repeat(OPEN, 5), 0.21, 0.21, ...repeat(OPEN, 5)]);
    expect(events(results)).toHaveLength(0);
  });

  it("follows eyes that narrow slowly, then still detects a blink", () => {
    const narrowing = Array.from({ length: 30 }, (_, i) => OPEN - (0.1 * i) / 29);
    const results = run(new BlinkDetector(), [...repeat(OPEN, 5), ...narrowing, ...repeat(0.2, 20), 0.05, ...repeat(0.2, 3)]);
    expect(events(results)).toHaveLength(1);
  });

  it("can still require several frames, with smoothing and absolute thresholds", () => {
    const strict = new BlinkDetector({ thresholdMode: "absolute", smoothing: 0.6, minActiveFrames: 2, minRestFrames: 2 });
    expect(events(run(strict, [...repeat(OPEN, 5), CLOSED, ...repeat(OPEN, 6)]))).toHaveLength(0);
    const again = new BlinkDetector({ thresholdMode: "absolute", smoothing: 0.6, minActiveFrames: 2, minRestFrames: 2 });
    expect(events(run(again, [...repeat(OPEN, 5), ...repeat(CLOSED, 3), ...repeat(OPEN, 6)]))).toHaveLength(1);
  });

  it("does not count eyes closed for longer than maxClosedMs", () => {
    const results = run(new BlinkDetector(), [...repeat(OPEN, 5), ...repeat(CLOSED, 40), ...repeat(OPEN, 5)]);
    expect(events(results)).toHaveLength(0);
  });

  it("needs to see the eyes open first", () => {
    const results = run(new BlinkDetector(), [...repeat(CLOSED, 5), ...repeat(OPEN, 5)]);
    expect(events(results)).toHaveLength(0);
  });

  it("only confirms the blink once the eyes open again", () => {
    const results = run(new BlinkDetector(), [...repeat(OPEN, 5), ...repeat(CLOSED, 3)]);
    expect(events(results)).toHaveLength(0);
    expect(results.at(-1)?.phase).toBe("active");
    expect(results.at(-1)?.progress).toBeGreaterThan(0);
  });

  it("disarms when the face is lost mid-blink", () => {
    const detector = new BlinkDetector();
    const values = [...repeat(OPEN, 5), ...repeat(CLOSED, 2), -1, CLOSED, ...repeat(OPEN, 5)];
    const results = feed(values, (v, ts) => (v < 0 ? null : ear(v, ts)), (input, ts) => detector.update(input, ts));
    expect(results[7]).toMatchObject({ hasData: false, phase: "idle", value: null });
    expect(events(results)).toHaveLength(0);
  });

  it("disarms after a long gap between frames", () => {
    const detector = new BlinkDetector();
    run(detector, repeat(OPEN, 5));
    const later = 10_000;
    const results = feed([...repeat(CLOSED, 3), ...repeat(OPEN, 3)], ear, (input, ts) => detector.update(input, ts), later);
    expect(events(results)).toHaveLength(0);
  });

  it("uses eye openness when the eyes come from blendshapes", () => {
    const detector = new BlinkDetector();
    const values = [...repeat(1, 5), ...repeat(0.05, 3), ...repeat(1, 4)];
    const results = feed(
      values,
      (v, ts) => analysis(ts, { eyes: { source: "blendshapes", openness: v, averageEar: null } }),
      (input, ts) => detector.update(input, ts),
    );
    expect(events(results)).toEqual([expect.objectContaining({ metric: "openness" })]);
  });

  it("discards events below minConfidence", () => {
    const results = run(new BlinkDetector({ minConfidence: 1 }), [...repeat(OPEN, 5), 0.17, 0.17, ...repeat(OPEN, 5)]);
    expect(events(results)).toHaveLength(0);
  });

  it("accepts raw engine results and FaceAnalysis timestamps", () => {
    const detector = new BlinkDetector();
    const analyzer = new FaceAnalyzer();
    const openings = [...repeat(0.5, 5), ...repeat(0.03, 3), ...repeat(0.5, 4)];
    const fromRaw = openings.map((o, i) => detector.update(syntheticFace({ eyeOpen: o }), i * FRAME_MS));
    expect(events(fromRaw)).toHaveLength(1);

    const fromAnalysis = new BlinkDetector();
    const results = openings.map((o, i) => fromAnalysis.update(analyzer.analyze(syntheticFace({ eyeOpen: o }), 1000 + i * FRAME_MS)));
    expect(events(results)).toHaveLength(1);
    expect(results[0]?.timestamp).toBe(1000);
  });

  it("reset clears the count", () => {
    const detector = new BlinkDetector();
    run(detector, [...repeat(OPEN, 5), ...repeat(CLOSED, 3), ...repeat(OPEN, 3)]);
    expect(detector.count).toBe(1);
    detector.reset();
    expect(detector.count).toBe(0);
  });

  it("validates options", () => {
    expect(() => new BlinkDetector({ closedEar: 0.3, openEar: 0.2 })).toThrow(RangeError);
    expect(() => new BlinkDetector({ smoothing: 0 })).toThrow(RangeError);
    expect(() => new BlinkDetector({ minConfidence: 2 })).toThrow(RangeError);
    expect(() => new BlinkDetector({ closedRatio: 0.9, openRatio: 0.8 })).toThrow(RangeError);
    expect(() => new BlinkDetector({ openRatio: 1.2 })).toThrow(RangeError);
    expect(() => new BlinkDetector({ thresholdMode: "fixed" as "absolute" })).toThrow(RangeError);
  });
});

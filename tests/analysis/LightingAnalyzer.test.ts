import { afterEach, describe, expect, it, vi } from "vitest";
import { LightingAnalyzer, LightingSampler, measureBrightness, type LightingImage } from "../../src/analysis/LightingAnalyzer";
import { FacialCheck } from "../../src/core/FacialCheck";
import { getInstruction } from "../../src/react/ChallengeInstructions";
import { resolveTexts } from "../../src/react/texts";
import { createVideo } from "../camera/mocks";
import { PERFORM } from "../challenges/frames";
import { flush, setup } from "../core/harness";

/** 10x10 image: `face` luminance inside the centered 4x4 box, `background` elsewhere. */
function image(face: number, background: number): LightingImage {
  const data = new Uint8ClampedArray(10 * 10 * 4);
  for (let y = 0; y < 10; y += 1) {
    for (let x = 0; x < 10; x += 1) {
      const v = x >= 3 && x < 7 && y >= 3 && y < 7 ? face : background;
      data.set([v, v, v, 255], (y * 10 + x) * 4);
    }
  }
  return { width: 10, height: 10, data };
}
const BOX = { x: 0.3, y: 0.3, width: 0.4, height: 0.4 };

afterEach(() => vi.restoreAllMocks());

describe("measureBrightness", () => {
  it("separates the face box from the background", () => {
    expect(measureBrightness(image(40, 200), BOX)).toEqual({ face: 40, background: 200 });
    expect(measureBrightness(image(90, 90), null)).toEqual({ face: 90, background: null });
  });
});

describe("LightingAnalyzer", () => {
  it.each([
    ["too-dark", 30, 40],
    ["backlit", 70, 220],
    [null, 140, 150],
    [null, 140, 230], // bright face in front of a bright window: fine
  ] as const)("reports %s (face %d, background %d) after two samples", (issue, face, background) => {
    const analyzer = new LightingAnalyzer();
    expect(analyzer.analyze(image(face, background), BOX, 0).issue).toBeNull();
    const second = analyzer.analyze(image(face, background), BOX, 400);
    expect(second.issue).toBe(issue);
    expect(second.faceBrightness).toBe(face);
  });

  it("does not flicker on a single bad or good sample", () => {
    const analyzer = new LightingAnalyzer();
    analyzer.analyze(image(30, 30), BOX, 0);
    expect(analyzer.analyze(image(30, 30), BOX, 1).issue).toBe("too-dark");
    expect(analyzer.analyze(image(150, 150), BOX, 2).issue).toBe("too-dark");
    expect(analyzer.analyze(image(150, 150), BOX, 3).issue).toBeNull();
  });

  it("honours custom thresholds", () => {
    const analyzer = new LightingAnalyzer({ minFaceBrightness: 20 });
    analyzer.analyze(image(30, 30), BOX, 0);
    expect(analyzer.analyze(image(30, 30), BOX, 1).issue).toBeNull();
  });
});

describe("LightingSampler", () => {
  function playingVideo() {
    const video = createVideo(640, 480);
    Object.defineProperty(video, "readyState", { value: 4, configurable: true });
    return video;
  }
  function stubCanvas(face: number, background: number) {
    const context = { drawImage: vi.fn(), getImageData: vi.fn(() => image(face, background)) };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context) as unknown as HTMLCanvasElement["getContext"]);
    return context;
  }

  it("waits for a video frame and samples at most every intervalMs", () => {
    const context = stubCanvas(30, 30);
    const sampler = new LightingSampler({ intervalMs: 400 });
    expect(sampler.sample(createVideo(), BOX, 0)).toBeNull(); // readyState 0: nothing yet
    const video = playingVideo();
    sampler.sample(video, BOX, 0);
    sampler.sample(video, BOX, 100);
    expect(context.drawImage).toHaveBeenCalledTimes(1);
    expect(sampler.sample(video, BOX, 400)?.issue).toBe("too-dark");
    expect(context.drawImage).toHaveBeenCalledTimes(2);
  });

  it("turns itself off without a 2D canvas", () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
    const sampler = new LightingSampler();
    const video = playingVideo();
    expect(sampler.sample(video, BOX, 0)).toBeNull();
    expect(sampler.sample(video, BOX, 1000)).toBeNull();
    expect(getContext).toHaveBeenCalledTimes(1);
  });

  it("adds the issue to the session's frame analysis", async () => {
    stubCanvas(30, 30);
    const t = setup({ challenges: ["blink"], lighting: { intervalMs: 0 } });
    Object.defineProperty(t.video, "readyState", { value: 4, configurable: true });
    const frames: { issues: readonly string[]; brightness: number | undefined }[] = [];
    t.facialCheck.on("frame", (a) => frames.push({ issues: a.issues, brightness: a.lighting?.faceBrightness }));
    await t.facialCheck.start();
    await t.play(PERFORM.blink.slice(0, 4));
    await flush();
    expect(frames.at(-1)?.issues).toContain("too-dark");
    expect(frames.at(-1)?.brightness).toBe(30);
  });

  it("can be turned off and validates its options", async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    const t = setup({ challenges: ["blink"], lighting: false });
    Object.defineProperty(t.video, "readyState", { value: 4, configurable: true });
    await t.facialCheck.start();
    await t.play(PERFORM.blink.slice(0, 3));
    expect(getContext).not.toHaveBeenCalled();
    expect(() => new FacialCheck({ lighting: { intervalMs: -1 } })).toThrow(expect.objectContaining({ code: "INVALID_CONFIG" }));
  });
});

describe("lighting in the instructions", () => {
  const texts = resolveTexts();
  it("is the main text before the challenges, a notice under the challenge while they run", () => {
    expect(getInstruction({ status: "waiting-face", faceIssues: ["too-dark"] })).toEqual({ text: texts.issues["too-dark"], tone: "warning" });
    expect(getInstruction({ status: "running", challenge: "smile", faceIssues: ["backlit"] })).toEqual({
      text: texts.challenges.smile,
      tone: "action",
      notice: texts.issues.backlit,
    });
    expect(getInstruction({ status: "running", challenge: "smile", faceIssues: ["backlit"], hint: "smile-bigger" }).notice).toBe(texts.issues.backlit);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCaptureOptions } from "../../src/capture/captures";
import { FacialCheck } from "../../src/core/FacialCheck";
import { FacialCheckError } from "../../src/core/FacialCheckError";
import type { CaptureFrameOptions } from "../../src/types/camera.types";
import type { ChallengeType } from "../../src/types/challenge.types";
import type { FacialCheckConfig } from "../../src/types/session.types";
import { PERFORM, rep } from "../challenges/frames";
import { decodeGif } from "../capture/gifDecoder";
import { flush, setup } from "./harness";

const invalid = (message: string): never => {
  throw new FacialCheckError("INVALID_CONFIG", message);
};

/** Canvas stub: `toBlob` gives a small JPEG-typed blob; pixels come from `color`. */
function fakeCanvas(width: number, height: number, color: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  (canvas as unknown as { color: number }).color = color;
  canvas.toBlob = (callback, type) => callback(new Blob([new Uint8Array([color])], { type: type ?? "image/png" }));
  return canvas;
}

/** 2D context stub for the GIF scratch canvas: getImageData returns the last drawn canvas color. */
function stubContext() {
  let color = 0;
  const context = {
    clearRect: vi.fn(),
    drawImage: vi.fn((source: { color?: number }) => (color = source.color ?? 0)),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < data.length; i += 4) data.set([color, 255 - color, 0, 255], i);
      return { width: w, height: h, data };
    }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context) as unknown as HTMLCanvasElement["getContext"]);
  return context;
}

async function capturedFlow(types: readonly ChallengeType[], captures: FacialCheckConfig["captures"]) {
  const t = setup(captures === undefined ? { challenges: types } : { challenges: types, captures });
  let n = 0;
  const captureFrame = vi
    .spyOn(t.camera, "captureFrame")
    .mockImplementation((options: CaptureFrameOptions = {}) => fakeCanvas(options.width ?? 640, options.height ?? 480, (n += 60)));
  await t.facialCheck.start();
  for (const type of types) await t.play(PERFORM[type]);
  await flush();
  await flush();
  return { ...t, captureFrame };
}

afterEach(() => vi.restoreAllMocks());

const captures0 = (t: { of: ReturnType<typeof setup>["of"] }) => t.of("completed")[0]?.captures;

describe("captures — one picture per completed challenge and a GIF", () => {
  it("is off by default: nothing is captured and result.captures is null", async () => {
    const t = await capturedFlow(["blink", "smile"], undefined);
    expect(t.facialCheck.getStatus()).toBe("completed");
    expect(t.captureFrame).not.toHaveBeenCalled();
    expect(t.facialCheck.getResults().captures).toBeNull();
  });

  it("returns the pictures in challenge order and an animated GIF in the completed result", async () => {
    const context = stubContext();
    const t = await capturedFlow(["blink", "smile", "open-mouth"], { maxWidth: 320, gif: { maxWidth: 160, delayMs: 400 } });

    expect(t.facialCheck.getStatus()).toBe("completed");
    // Scaled from the 640x480 video to maxWidth, mirrored like the preview.
    expect(t.captureFrame).toHaveBeenCalledWith({ width: 320, height: 240, mirror: true });
    // The face was ready and frontal before the first challenge: a portrait was kept.
    expect(captures0(t)?.portrait).toMatchObject({ width: 320, height: 240, yaw: 0 });
    expect(captures0(t)?.portrait?.image.type).toBe("image/jpeg");
    const result = t.of("completed")[0];
    const captures = result?.captures;
    expect(captures?.frames.map((f) => [f.challenge, f.index, f.width, f.height, f.image.type])).toEqual([
      ["blink", 0, 320, 240, "image/jpeg"],
      ["smile", 1, 320, 240, "image/jpeg"],
      ["open-mouth", 2, 320, 240, "image/jpeg"],
    ]);
    expect(captures?.gif?.type).toBe("image/gif");
    expect(context.getImageData).toHaveBeenCalledWith(0, 0, 160, 120);

    const gif = decodeGif(new Uint8Array(await (captures?.gif as Blob).arrayBuffer()));
    expect(gif).toMatchObject({ width: 160, height: 120, loops: true });
    // Portrait first, then one frame per challenge.
    expect(gif.frames.map((f) => f.delayCs)).toEqual([40, 40, 40, 40]);
    // The status was not moved to a PAD phase when there is no PAD.
    expect(t.of("statusChange").map((e) => e.status)).not.toContain("analyzing-pad");
  });

  it("skips the portrait with portrait: false", async () => {
    stubContext();
    const t = await capturedFlow(["blink", "smile"], { portrait: false });
    const captures = t.facialCheck.getResults().captures;
    expect(captures?.portrait).toBeNull();
    expect(t.captureFrame).toHaveBeenCalledTimes(2);
    const gif = decodeGif(new Uint8Array(await (captures?.gif as Blob).arrayBuffer()));
    expect(gif.frames).toHaveLength(2);
  });

  it("keeps pictures but skips the GIF with gif: false, and uses the requested format", async () => {
    const t = await capturedFlow(["blink"], { gif: false, imageType: "image/png", mirror: false, portrait: false });
    expect(t.captureFrame).toHaveBeenCalledWith({ width: 640, height: 480, mirror: false });
    const captures = t.facialCheck.getResults().captures;
    expect(captures?.frames).toHaveLength(1);
    expect(captures?.frames[0]?.image.type).toBe("image/png");
    expect(captures?.gif).toBeNull();
  });

  it("returns the pictures of the completed challenges when the session fails", async () => {
    stubContext();
    const t = setup({ challenges: ["blink", "smile"], timeoutMs: 500, maxAttempts: 1, captures: true });
    vi.spyOn(t.camera, "captureFrame").mockImplementation(() => fakeCanvas(64, 48, 10));
    await t.facialCheck.start();
    await t.play(PERFORM.blink);
    await t.play(rep("neutral", 20));
    await flush();
    const result = t.facialCheck.getResults();
    expect(result.status).toBe("failed");
    expect(result.captures?.frames.map((f) => f.challenge)).toEqual(["blink"]);
    expect(result.captures?.gif).not.toBeNull();
  });

  it("captures alongside the PAD", async () => {
    stubContext();
    const analyze = vi.fn(async () => ({ id: "p", status: "INCONCLUSIVE" as const, results: [], aggregation: "strict" as const, startedAt: 0, completedAt: 0 }));
    const t = setup({ challenges: ["blink"], captures: { gif: false }, padDetector: { analyze } });
    vi.spyOn(t.camera, "captureFrame").mockImplementation(() => fakeCanvas(64, 48, 10));
    await t.facialCheck.start();
    await t.play(PERFORM.blink);
    await flush();
    const result = t.facialCheck.getResults();
    expect(result.status).toBe("completed");
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(result.captures?.frames).toHaveLength(1);
  });

  it("does not fail the session when a picture cannot be taken", async () => {
    const t = setup({ challenges: ["blink"], captures: true });
    vi.spyOn(t.camera, "captureFrame").mockImplementation(() => {
      throw new Error("no frame");
    });
    await t.facialCheck.start();
    await t.play(PERFORM.blink);
    await flush();
    expect(t.facialCheck.getStatus()).toBe("completed");
    expect(t.facialCheck.getResults().captures).toEqual({ frames: [], portrait: null, gif: null, video: null });
  });

  it("reports a failing GIF build as a non-fatal CAPTURE_ERROR", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
      throw new Error("canvas broken");
    });
    const t = setup({ challenges: ["blink"], captures: true });
    vi.spyOn(t.camera, "captureFrame").mockImplementation(() => fakeCanvas(64, 48, 10));
    await t.facialCheck.start();
    await t.play(PERFORM.blink);
    await flush();
    expect(t.facialCheck.getStatus()).toBe("completed");
    expect(t.facialCheck.getResults().captures).toBeNull();
    expect(t.of("error").map((e) => [e.error.code, e.fatal])).toEqual([["CAPTURE_ERROR", false]]);
  });
});

describe("captures — quality presets", () => {
  it("applies the presets, explicit settings win", () => {
    const low = resolveCaptureOptions({ quality: "low", gif: { quality: "low" }, video: { quality: "low" } }, invalid);
    expect(low).toMatchObject({ maxWidth: 480, quality: 0.6, gif: { maxWidth: 240, colors: 64 }, video: { videoBitsPerSecond: 400_000 } });
    const high = resolveCaptureOptions({ quality: "high", gif: { quality: "high" }, video: { quality: "high" } }, invalid);
    expect(high).toMatchObject({ maxWidth: 1280, quality: 0.92, gif: { maxWidth: 480, colors: 256 }, video: { videoBitsPerSecond: 2_500_000 } });
    const mixed = resolveCaptureOptions(
      { quality: "low", maxWidth: 800, gif: { quality: "low", colors: 200 }, video: { quality: "low", videoBitsPerSecond: 123_000, mimeType: "video/mp4", maxDurationMs: 5000 } },
      invalid,
    );
    expect(mixed).toMatchObject({ maxWidth: 800, quality: 0.6, gif: { maxWidth: 240, colors: 200 }, video: { videoBitsPerSecond: 123_000, mimeType: "video/mp4", maxDurationMs: 5000 } });
    expect(resolveCaptureOptions({ quality: 0.5 }, invalid)?.quality).toBe(0.5);
    expect(resolveCaptureOptions({ video: true }, invalid)?.video).toEqual({ videoBitsPerSecond: 1_000_000, mimeType: undefined, maxDurationMs: 20_000 });
  });

  it.each([
    [{ quality: "ultra" as "high" }],
    [{ gif: { quality: "max" as "high" } }],
    [{ gif: { colors: 1 } }],
    [{ video: { quality: "4k" as "high" } }],
    [{ video: { videoBitsPerSecond: 0 } }],
    [{ video: { maxDurationMs: -1 } }],
  ])("rejects %j", (captures) => {
    expect(() => resolveCaptureOptions(captures, invalid)).toThrow(expect.objectContaining({ code: "INVALID_CONFIG" }));
  });
});

describe("captures — configuration", () => {
  it("resolves the defaults", () => {
    expect(resolveCaptureOptions(undefined, invalid)).toBeNull();
    expect(resolveCaptureOptions(false, invalid)).toBeNull();
    expect(resolveCaptureOptions(true, invalid)).toEqual({
      maxWidth: 640,
      mirror: true,
      imageType: "image/jpeg",
      quality: 0.9,
      gif: { delayMs: 700, maxWidth: 320, colors: 256, loop: true },
      portrait: true,
      video: null,
    });
  });

  it.each([
    [{ maxWidth: 0 }],
    [{ quality: 2 }],
    [{ imageType: "image/bmp" as "image/png" }],
    [{ gif: { delayMs: 5 } }],
    [{ gif: { maxWidth: 1.5 } }],
  ])("rejects invalid settings %j with INVALID_CONFIG", (captures) => {
    expect(() => new FacialCheck({ captures })).toThrow(expect.objectContaining({ code: "INVALID_CONFIG" }));
  });
});

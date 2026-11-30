import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isVideoRecordingSupported, pickVideoMimeType, SessionVideoRecorder } from "../../src/capture/VideoRecorder";
import { PERFORM } from "../challenges/frames";
import { flush, setup } from "../core/harness";

/** MediaRecorder stand-in: emits one chunk per `start` timeslice tick and on stop. */
class FakeRecorder extends EventTarget {
  static supported = ["video/webm;codecs=vp8", "video/webm"];
  static instances: FakeRecorder[] = [];
  static isTypeSupported(type: string) {
    return FakeRecorder.supported.includes(type);
  }
  state: "inactive" | "recording" = "inactive";
  readonly mimeType: string;
  constructor(
    readonly stream: unknown,
    readonly options: { mimeType?: string; videoBitsPerSecond?: number },
  ) {
    super();
    this.mimeType = options.mimeType ?? "";
    FakeRecorder.instances.push(this);
  }
  start() {
    this.state = "recording";
    this.chunk(3);
  }
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.chunk(2);
    queueMicrotask(() => this.dispatchEvent(new Event("stop")));
  }
  chunk(size: number) {
    const event = Object.assign(new Event("dataavailable"), { data: new Blob([new Uint8Array(size)]) });
    this.dispatchEvent(event);
  }
}

beforeEach(() => {
  FakeRecorder.instances = [];
  vi.stubGlobal("MediaRecorder", FakeRecorder);
});
afterEach(() => vi.unstubAllGlobals());

describe("pickVideoMimeType", () => {
  it("uses the preferred type when supported, else the first supported candidate", () => {
    expect(pickVideoMimeType("video/webm")).toBe("video/webm");
    expect(pickVideoMimeType("video/mp4")).toBe("video/webm;codecs=vp8");
    expect(pickVideoMimeType()).toBe("video/webm;codecs=vp8");
    FakeRecorder.supported = [];
    expect(pickVideoMimeType()).toBeUndefined();
    FakeRecorder.supported = ["video/webm;codecs=vp8", "video/webm"];
  });

  it("reports support", () => {
    expect(isVideoRecordingSupported()).toBe(true);
    vi.stubGlobal("MediaRecorder", undefined);
    expect(isVideoRecordingSupported()).toBe(false);
  });
});

describe("SessionVideoRecorder", () => {
  const options = { videoBitsPerSecond: 400_000, mimeType: undefined, maxDurationMs: 20_000 };

  it("records with the requested bitrate and hands over the video on stop", async () => {
    let clock = 1000;
    const recorder = new SessionVideoRecorder({} as MediaStream, options, () => clock);
    recorder.start();
    clock = 4500;
    const video = await recorder.stop();
    expect(FakeRecorder.instances[0]?.options).toEqual({ mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 400_000 });
    expect(video).toMatchObject({ mimeType: "video/webm;codecs=vp8", startedAt: 1000, durationMs: 3500, videoBitsPerSecond: 400_000 });
    expect(video?.blob.size).toBe(5);
  });

  it("stops by itself after maxDurationMs", async () => {
    vi.useFakeTimers();
    const recorder = new SessionVideoRecorder({} as MediaStream, { ...options, maxDurationMs: 3000 }, () => Date.now());
    recorder.start();
    vi.advanceTimersByTime(3000);
    expect(FakeRecorder.instances[0]?.state).toBe("inactive");
    vi.useRealTimers();
    expect((await recorder.stop())?.blob.size).toBe(5);
  });

  it("discard() drops what was recorded", async () => {
    const recorder = new SessionVideoRecorder({} as MediaStream, options, () => 0);
    recorder.start();
    recorder.discard();
    expect(await recorder.stop()).toBeNull();
  });
});

describe("captures.video in a session", () => {
  it("records the challenges and returns the video in the result", async () => {
    const t = setup({ challenges: ["blink", "smile"], captures: { gif: false, portrait: false, video: { quality: "high" } } });
    vi.spyOn(t.camera, "captureFrame").mockImplementation(() => {
      throw new Error("no frame");
    });
    await t.facialCheck.start();
    await t.play(PERFORM.blink);
    await t.play(PERFORM.smile);
    await flush();
    await flush();
    const result = t.facialCheck.getResults();
    expect(result.status).toBe("completed");
    expect(FakeRecorder.instances).toHaveLength(1);
    expect(FakeRecorder.instances[0]?.options.videoBitsPerSecond).toBe(2_500_000);
    expect(result.captures?.video).toMatchObject({ mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 2_500_000 });
    expect(result.captures?.video?.blob.size).toBeGreaterThan(0);
    // The recorder was stopped before the camera was released.
    expect(t.stream.tracks.every((track) => track.readyState === "ended")).toBe(true);
  });

  it("drops the video when the session is stopped, and gives null without MediaRecorder", async () => {
    const t = setup({ challenges: ["blink"], captures: { video: true } });
    await t.facialCheck.start();
    await t.play(PERFORM.blink.slice(0, 3));
    t.facialCheck.stop();
    expect(FakeRecorder.instances[0]?.state).toBe("inactive");
    expect(t.facialCheck.getResults().captures).toBeNull();

    vi.stubGlobal("MediaRecorder", undefined);
    const u = setup({ challenges: ["blink"], captures: { video: true, gif: false } });
    vi.spyOn(u.camera, "captureFrame").mockImplementation(() => {
      throw new Error("no frame");
    });
    await u.facialCheck.start();
    await u.play(PERFORM.blink);
    await flush();
    expect(u.facialCheck.getResults().captures?.video).toBeNull();
  });
});

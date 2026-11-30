import type { VideoCapture } from "../types/capture.types";
import type { ResolvedVideoOptions } from "./captures";

/** Containers / codecs tried, in order, when none is given or the given one is not supported. */
export const VIDEO_MIME_CANDIDATES: readonly string[] = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4;codecs=avc1",
  "video/mp4",
];

/** Longest wait for the recorder to hand over its last chunk after `stop()`, in ms. */
const STOP_TIMEOUT_MS = 2000;

type RecorderCtor = typeof MediaRecorder;

function recorderCtor(): RecorderCtor | null {
  const ctor = (globalThis as { MediaRecorder?: RecorderCtor }).MediaRecorder;
  return typeof ctor === "function" ? ctor : null;
}

/** Whether this browser can record video (`MediaRecorder`). */
export function isVideoRecordingSupported(): boolean {
  return recorderCtor() !== null;
}

/**
 * Container / codec to record with: `preferred` when supported, otherwise
 * the first supported of `VIDEO_MIME_CANDIDATES`, or `undefined` (the
 * browser's default) when support can't be queried.
 */
export function pickVideoMimeType(preferred?: string): string | undefined {
  const ctor = recorderCtor();
  if (!ctor || typeof ctor.isTypeSupported !== "function") return preferred;
  for (const type of preferred ? [preferred, ...VIDEO_MIME_CANDIDATES] : VIDEO_MIME_CANDIDATES) {
    if (ctor.isTypeSupported(type)) return type;
  }
  return undefined;
}

/**
 * Records the camera stream of a session with `MediaRecorder`, keeping the
 * chunks in memory only. `stop()` hands over the video; `discard()` drops it.
 */
export class SessionVideoRecorder {
  private readonly recorder: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private readonly mimeType: string;
  private startedAt = 0;
  private stoppedAt: number | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped: Promise<void>;
  private discarded = false;

  /** @throws when `MediaRecorder` is missing or rejects the stream / settings. */
  constructor(
    stream: MediaStream,
    private readonly options: ResolvedVideoOptions,
    private readonly now: () => number,
  ) {
    const Ctor = recorderCtor();
    if (!Ctor) throw new Error("MediaRecorder is not available.");
    const mimeType = pickVideoMimeType(options.mimeType);
    this.recorder = new Ctor(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: options.videoBitsPerSecond,
    });
    this.mimeType = this.recorder.mimeType || mimeType || "video/webm";
    this.recorder.addEventListener("dataavailable", (event) => {
      const data = (event as BlobEvent).data;
      if (!this.discarded && data && data.size > 0) this.chunks.push(data);
    });
    this.stopped = new Promise((resolve) => this.recorder.addEventListener("stop", () => resolve(), { once: true }));
  }

  start(): void {
    this.startedAt = this.now();
    // Chunks every second, so a recorder cut short (tab closed, track ended) still has data.
    this.recorder.start(1000);
    this.maxTimer = setTimeout(() => this.halt(), this.options.maxDurationMs);
  }

  /** Stops the recording and resolves with the video, or `null` when nothing was recorded. */
  async stop(): Promise<VideoCapture | null> {
    this.halt();
    await Promise.race([this.stopped, new Promise((resolve) => setTimeout(resolve, STOP_TIMEOUT_MS))]);
    if (this.discarded || this.chunks.length === 0) return null;
    const blob = new Blob(this.chunks, { type: this.mimeType });
    this.chunks.length = 0;
    return {
      blob,
      mimeType: this.mimeType,
      startedAt: this.startedAt,
      durationMs: Math.max(0, (this.stoppedAt ?? this.now()) - this.startedAt),
      videoBitsPerSecond: this.options.videoBitsPerSecond,
    };
  }

  /** Stops the recording and drops everything recorded. */
  discard(): void {
    this.discarded = true;
    this.chunks.length = 0;
    this.halt();
  }

  private halt(): void {
    if (this.maxTimer !== null) clearTimeout(this.maxTimer);
    this.maxTimer = null;
    if (this.stoppedAt === null) this.stoppedAt = this.now();
    try {
      if (this.recorder.state !== "inactive") this.recorder.stop();
    } catch {
      // Already stopped (e.g. the track ended).
    }
  }
}

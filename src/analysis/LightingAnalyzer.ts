import type { FaceBoundingBox as FaceBox } from "../types/face.types";
import type { LightingAnalysis, LightingIssue, LightingOptions } from "../types/analysis.types";

/** RGBA pixels (an `ImageData` satisfies it). */
export interface LightingImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
}

export const LIGHTING_DEFAULTS = Object.freeze({
  intervalMs: 400,
  minFaceBrightness: 60,
  backlitDifference: 60,
  backlitMaxFace: 120,
  sampleWidth: 64,
});

/** Mean luminance (0–255, Rec. 601) inside and outside the face box. */
export function measureBrightness(image: LightingImage, box: FaceBox | null): { face: number; background: number | null } {
  const { width, height, data } = image;
  const x0 = box ? Math.max(0, Math.floor(box.x * width)) : 0;
  const y0 = box ? Math.max(0, Math.floor(box.y * height)) : 0;
  const x1 = box ? Math.min(width, Math.ceil((box.x + box.width) * width)) : width;
  const y1 = box ? Math.min(height, Math.ceil((box.y + box.height) * height)) : height;
  let face = 0;
  let faceCount = 0;
  let bg = 0;
  let bgCount = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const l = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        face += l;
        faceCount += 1;
      } else {
        bg += l;
        bgCount += 1;
      }
    }
  }
  return { face: faceCount ? face / faceCount : 0, background: box && bgCount ? bg / bgCount : null };
}

/**
 * Tells whether the face is too dark or backlit (a bright window or lamp
 * behind the user), from small, downscaled frames. An issue is reported after
 * two samples in a row and cleared after two good ones, so it doesn't flicker.
 */
export class LightingAnalyzer {
  private readonly options: Required<Omit<LightingOptions, "intervalMs">>;
  /** Candidate state waiting for a second sample (`undefined` = none). */
  private pending: LightingIssue | null | undefined = undefined;
  private current: LightingIssue | null = null;

  constructor(options: Omit<LightingOptions, "intervalMs"> = {}) {
    this.options = {
      minFaceBrightness: options.minFaceBrightness ?? LIGHTING_DEFAULTS.minFaceBrightness,
      backlitDifference: options.backlitDifference ?? LIGHTING_DEFAULTS.backlitDifference,
    };
  }

  analyze(image: LightingImage, box: FaceBox | null, timestamp: number): LightingAnalysis {
    const { face, background } = measureBrightness(image, box);
    const o = this.options;
    let raw: LightingIssue | null = null;
    if (background !== null && background - face >= o.backlitDifference && face < LIGHTING_DEFAULTS.backlitMaxFace) raw = "backlit";
    else if (face < o.minFaceBrightness) raw = "too-dark";

    if (raw === this.current) {
      this.pending = undefined;
    } else if (raw === this.pending) {
      this.current = raw;
      this.pending = undefined;
    } else {
      this.pending = raw;
    }
    return { timestamp, faceBrightness: Math.round(face), backgroundBrightness: background === null ? null : Math.round(background), issue: this.current };
  }

  reset(): void {
    this.pending = undefined;
    this.current = null;
  }
}

/**
 * Samples the `<video>` every `intervalMs` into a small canvas and runs a
 * `LightingAnalyzer` on it. Does nothing until the video has a frame, and
 * turns itself off if no 2D canvas is available. Frames are never kept.
 */
export class LightingSampler {
  private readonly analyzer: LightingAnalyzer;
  private readonly intervalMs: number;
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private disabled = false;
  private lastAt = Number.NEGATIVE_INFINITY;
  private last: LightingAnalysis | null = null;

  constructor(options: LightingOptions = {}) {
    this.intervalMs = options.intervalMs ?? LIGHTING_DEFAULTS.intervalMs;
    this.analyzer = new LightingAnalyzer(options);
  }

  /** Latest analysis (sampled at most every `intervalMs`), or `null` when unavailable. */
  sample(video: HTMLVideoElement, box: FaceBox | null, timestamp: number): LightingAnalysis | null {
    if (this.disabled) return null;
    if (timestamp - this.lastAt < this.intervalMs) return this.last;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return this.last;
    this.lastAt = timestamp;
    try {
      const context = this.getContext(video);
      if (!context || !this.canvas) {
        this.disabled = true;
        return null;
      }
      const { width, height } = this.canvas;
      context.drawImage(video, 0, 0, width, height);
      this.last = this.analyzer.analyze(context.getImageData(0, 0, width, height), box, timestamp);
    } catch {
      this.disabled = true;
      this.last = null;
    }
    return this.last;
  }

  reset(): void {
    this.analyzer.reset();
    this.lastAt = Number.NEGATIVE_INFINITY;
    this.last = null;
  }

  private getContext(video: HTMLVideoElement): CanvasRenderingContext2D | null {
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = LIGHTING_DEFAULTS.sampleWidth;
      this.canvas.height = Math.max(1, Math.round((LIGHTING_DEFAULTS.sampleWidth * video.videoHeight) / video.videoWidth));
      this.context = this.canvas.getContext("2d", { willReadFrequently: true });
    }
    return this.context;
  }
}

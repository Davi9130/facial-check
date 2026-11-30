/**
 * Optional captures of a session: one picture per completed challenge and an
 * animated GIF made from them.
 *
 * Captures are biometric data. They are off by default; once enabled, your
 * app is collecting that data and is responsible for consent, retention and
 * protection (e.g. LGPD). The SDK keeps them only in the result it hands you.
 */

import type { ChallengeType } from "./challenge.types";

/** Image formats for the per-challenge pictures (as accepted by `canvas.toBlob`). */
export type CaptureImageType = "image/jpeg" | "image/png" | "image/webp";

/**
 * Quality preset, a shortcut for the size settings of a capture. Explicit
 * settings (`maxWidth`, `quality`, `colors`, `videoBitsPerSecond`) win over it.
 *
 * | Preset | Pictures | GIF | Video |
 * | --- | --- | --- | --- |
 * | `low` | 480 px, quality 0.6 | 240 px, 64 colors | 400 kbps |
 * | `medium` | 640 px, quality 0.8 | 320 px, 128 colors | 1 Mbps |
 * | `high` | 1280 px, quality 0.92 | 480 px, 256 colors | 2.5 Mbps |
 */
export type CaptureQuality = "low" | "medium" | "high";

/** GIF settings of `FacialCheckCaptureOptions.gif`. */
export interface FacialCheckGifOptions {
  /** Preset for `maxWidth` and `colors`. Default: none (320 px, 256 colors). */
  quality?: CaptureQuality;
  /** Palette size, 2–256. Fewer colors make a smaller file with more banding. Default: `256`. */
  colors?: number;
  /** Time each frame stays on screen, in ms. Default: `700`. */
  delayMs?: number;
  /** Width of the GIF in px (height keeps the aspect ratio; never upscaled). Default: `320`. */
  maxWidth?: number;
  /** Loop forever. Default: `true`. */
  loop?: boolean;
}

/** Video settings of `FacialCheckCaptureOptions.video`. */
export interface FacialCheckVideoOptions {
  /** Preset for `videoBitsPerSecond`. Default: `"medium"`. */
  quality?: CaptureQuality;
  /** Target bitrate of the video, in bits per second. Overrides `quality`. */
  videoBitsPerSecond?: number;
  /**
   * Preferred container / codec, e.g. `"video/webm;codecs=vp9"` or
   * `"video/mp4"`. When the browser can't record it, the first supported of
   * WebM VP9, WebM VP8, WebM and MP4 is used. Default: that list.
   */
  mimeType?: string;
  /** Recording stops after this long, in ms (the rest of the session is not recorded). Default: `20000`. */
  maxDurationMs?: number;
}

/** `FacialCheckConfig.captures` settings. */
export interface FacialCheckCaptureOptions {
  /**
   * Quality of the pictures (per challenge and portrait): a preset for
   * `maxWidth` and the encoder quality, or the encoder quality itself (0–1,
   * for `image/jpeg` and `image/webp`). Default: `0.9` at 640 px.
   */
  quality?: number | CaptureQuality;
  /** Width of each picture in px (height keeps the aspect ratio; never upscaled). Default: `640`. */
  maxWidth?: number;
  /** Flip the pictures horizontally, as the selfie preview shows them. Default: `true`. */
  mirror?: boolean;
  /** Format of each picture. Default: `"image/jpeg"`. */
  imageType?: CaptureImageType;
  /** Build an animated GIF from the pictures (`true` or settings), or not (`false`). Default: `true`. */
  gif?: boolean | FacialCheckGifOptions;
  /**
   * Also keep the most frontal picture of the session, taken while the face
   * was ready (centered, still, at the right distance, well lit). It opens
   * the GIF. Default: `true`.
   */
  portrait?: boolean;
  /**
   * Record a short video (no audio) of the challenges with `MediaRecorder`,
   * from the first challenge until they end: `true` or settings. Returned in
   * `result.captures.video`. It is not mirrored (it is what the camera sees).
   * Default: `false`.
   */
  video?: boolean | FacialCheckVideoOptions;
}

/** Video of the challenges (`FacialCheckCaptures.video`). */
export interface VideoCapture {
  readonly blob: Blob;
  /** Container / codec actually used (e.g. `video/webm;codecs=vp9`). */
  readonly mimeType: string;
  /** Epoch ms when the recording started (the first challenge). */
  readonly startedAt: number;
  readonly durationMs: number;
  /** Bitrate requested from the recorder. */
  readonly videoBitsPerSecond: number;
}

/** Most frontal picture of the session (`FacialCheckCaptures.portrait`). */
export interface PortraitCapture {
  /** Epoch ms when the picture was taken. */
  readonly timestamp: number;
  readonly width: number;
  readonly height: number;
  readonly image: Blob;
  /** Head pose when it was taken (degrees). */
  readonly yaw: number;
  readonly pitch: number;
}

/** Picture taken when a challenge was completed. */
export interface ChallengeCapture {
  readonly challenge: ChallengeType;
  /** Position of the challenge in the session sequence (0-based). */
  readonly index: number;
  /** Epoch ms when the picture was taken. */
  readonly timestamp: number;
  readonly width: number;
  readonly height: number;
  readonly image: Blob;
}

/** `FacialCheckResult.captures`. */
export interface FacialCheckCaptures {
  /** One picture per completed challenge, in completion order. */
  readonly frames: readonly ChallengeCapture[];
  /** Most frontal picture of the session, or `null` (disabled, or the face was never ready and frontal). */
  readonly portrait: PortraitCapture | null;
  /** Animated GIF of `portrait` then `frames` (`image/gif`), or `null` when disabled, with no frame or when encoding failed. */
  readonly gif: Blob | null;
  /** Video of the challenges, or `null` (disabled, `MediaRecorder` unavailable or recording failed). */
  readonly video: VideoCapture | null;
}

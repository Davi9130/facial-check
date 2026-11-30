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

/** GIF settings of `FacialCheckCaptureOptions.gif`. */
export interface FacialCheckGifOptions {
  /** Time each frame stays on screen, in ms. Default: `700`. */
  delayMs?: number;
  /** Width of the GIF in px (height keeps the aspect ratio; never upscaled). Default: `320`. */
  maxWidth?: number;
  /** Loop forever. Default: `true`. */
  loop?: boolean;
}

/** `FacialCheckConfig.captures` settings. */
export interface FacialCheckCaptureOptions {
  /** Width of each picture in px (height keeps the aspect ratio; never upscaled). Default: `640`. */
  maxWidth?: number;
  /** Flip the pictures horizontally, as the selfie preview shows them. Default: `true`. */
  mirror?: boolean;
  /** Format of each picture. Default: `"image/jpeg"`. */
  imageType?: CaptureImageType;
  /** Quality from 0 to 1 for `image/jpeg` and `image/webp`. Default: `0.9`. */
  quality?: number;
  /** Build an animated GIF from the pictures (`true` or settings), or not (`false`). Default: `true`. */
  gif?: boolean | FacialCheckGifOptions;
  /**
   * Also keep the most frontal picture of the session, taken while the face
   * was ready (centered, still, at the right distance, well lit). It opens
   * the GIF. Default: `true`.
   */
  portrait?: boolean;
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
}

import type {
  CaptureImageType,
  ChallengeCapture,
  FacialCheckCaptureOptions,
  FacialCheckCaptures,
  PortraitCapture,
} from "../types/capture.types";
import type { ChallengeType } from "../types/challenge.types";
import { encodeGif } from "./gif";

export const CAPTURE_DEFAULTS = Object.freeze({
  maxWidth: 640,
  mirror: true,
  imageType: "image/jpeg" as CaptureImageType,
  quality: 0.9,
  gifDelayMs: 700,
  gifMaxWidth: 320,
  gifLoop: true,
});

/** `FacialCheckConfig.captures` with every default applied. */
export interface ResolvedCaptureOptions {
  readonly maxWidth: number;
  readonly mirror: boolean;
  readonly imageType: CaptureImageType;
  readonly quality: number;
  /** `null` when the GIF is disabled. */
  readonly gif: { readonly delayMs: number; readonly maxWidth: number; readonly loop: boolean } | null;
  readonly portrait: boolean;
}

/** Frontal picture kept in memory until the session ends. */
export interface PendingPortrait {
  readonly timestamp: number;
  readonly canvas: HTMLCanvasElement;
  readonly yaw: number;
  readonly pitch: number;
}

/** Picture kept in memory until the session ends. */
export interface PendingCapture {
  readonly challenge: ChallengeType;
  readonly index: number;
  readonly timestamp: number;
  readonly canvas: HTMLCanvasElement;
}

const IMAGE_TYPES: readonly CaptureImageType[] = ["image/jpeg", "image/png", "image/webp"];

/**
 * Validates `captures` and applies the defaults. `null` when captures are off.
 *
 * @param invalid Called with a message when a setting is invalid; must throw.
 */
export function resolveCaptureOptions(
  captures: boolean | FacialCheckCaptureOptions | undefined,
  invalid: (message: string) => never,
): ResolvedCaptureOptions | null {
  if (captures === undefined || captures === false) return null;
  const o: FacialCheckCaptureOptions = captures === true ? {} : captures;
  const maxWidth = o.maxWidth ?? CAPTURE_DEFAULTS.maxWidth;
  if (!(Number.isInteger(maxWidth) && maxWidth > 0)) invalid(`captures.maxWidth must be a positive integer (got ${maxWidth}).`);
  const quality = o.quality ?? CAPTURE_DEFAULTS.quality;
  if (!(Number.isFinite(quality) && quality >= 0 && quality <= 1)) invalid(`captures.quality must be between 0 and 1 (got ${quality}).`);
  const imageType = o.imageType ?? CAPTURE_DEFAULTS.imageType;
  if (!IMAGE_TYPES.includes(imageType)) invalid(`captures.imageType must be one of ${IMAGE_TYPES.join(", ")} (got ${String(imageType)}).`);

  let gif: ResolvedCaptureOptions["gif"] = null;
  if (o.gif !== false) {
    const g = o.gif === undefined || o.gif === true ? {} : o.gif;
    const delayMs = g.delayMs ?? CAPTURE_DEFAULTS.gifDelayMs;
    if (!(Number.isFinite(delayMs) && delayMs >= 20)) invalid(`captures.gif.delayMs must be a number >= 20 (got ${delayMs}).`);
    const gifMaxWidth = g.maxWidth ?? CAPTURE_DEFAULTS.gifMaxWidth;
    if (!(Number.isInteger(gifMaxWidth) && gifMaxWidth > 0)) invalid(`captures.gif.maxWidth must be a positive integer (got ${gifMaxWidth}).`);
    gif = { delayMs, maxWidth: gifMaxWidth, loop: g.loop ?? CAPTURE_DEFAULTS.gifLoop };
  }

  return { maxWidth, mirror: o.mirror ?? CAPTURE_DEFAULTS.mirror, imageType, quality, gif, portrait: o.portrait ?? true };
}

/** Output size for a source of `width`x`height` bounded by `maxWidth` (never upscaled). */
export function fitWidth(width: number, height: number, maxWidth: number): { width: number; height: number } {
  if (width <= maxWidth) return { width, height };
  return { width: maxWidth, height: Math.max(1, Math.round((height * maxWidth) / width)) };
}

/**
 * Turns the pending pictures into Blobs and, when enabled, an animated GIF.
 * A picture that cannot be encoded is skipped; a GIF that cannot be built is
 * `null`.
 */
export async function buildCaptures(
  pending: readonly PendingCapture[],
  options: ResolvedCaptureOptions,
  pendingPortrait: PendingPortrait | null = null,
): Promise<FacialCheckCaptures> {
  const frames: ChallengeCapture[] = [];
  for (const p of pending) {
    const image = await canvasToBlob(p.canvas, options.imageType, options.quality);
    if (image === null) continue;
    frames.push({ challenge: p.challenge, index: p.index, timestamp: p.timestamp, width: p.canvas.width, height: p.canvas.height, image });
  }
  let portrait: PortraitCapture | null = null;
  if (pendingPortrait) {
    const image = await canvasToBlob(pendingPortrait.canvas, options.imageType, options.quality);
    if (image) {
      const { timestamp, canvas, yaw, pitch } = pendingPortrait;
      portrait = { timestamp, width: canvas.width, height: canvas.height, image, yaw, pitch };
    }
  }
  const canvases = [...(portrait && pendingPortrait ? [pendingPortrait.canvas] : []), ...pending.map((p) => p.canvas)];
  const gif = options.gif && canvases.length > 0 ? buildGif(canvases, options.gif) : null;
  return { frames, portrait, gif };
}

function buildGif(canvases: readonly HTMLCanvasElement[], options: NonNullable<ResolvedCaptureOptions["gif"]>): Blob | null {
  const first = canvases[0];
  if (first === undefined || first.width === 0 || first.height === 0) return null;
  const { width, height } = fitWidth(first.width, first.height, options.maxWidth);
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const context = scratch.getContext("2d", { willReadFrequently: true });
  if (context === null) return null;
  const data = canvases.map((canvas) => {
    context.clearRect(0, 0, width, height);
    context.drawImage(canvas, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  });
  const bytes = encodeGif(data, { delayMs: options.delayMs, loop: options.loop });
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/gif" });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: CaptureImageType, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

import { CHALLENGE_TYPES } from "../challenges/catalog";
import type { ChallengeType } from "../types/challenge.types";
import type { FaceEngine } from "./FaceEngine";

/**
 * Challenges the face-api.js engine can run: every challenge except `blink`.
 *
 * The 68 landmarks of face-api.js 0.22.2 do not follow the eyelids. Measured
 * on real video, the Eye Aspect Ratio drops only about 8–13% during a blink
 * (MediaPipe: about 85%), less than its frame-to-frame noise with the eyes
 * open, so no threshold separates a blink from open eyes.
 */
export const FACE_API_SUPPORTED_CHALLENGES: readonly ChallengeType[] = Object.freeze(
  CHALLENGE_TYPES.filter((type) => type !== "blink"),
);

/** Challenges a built-in engine (by name) or a `FaceEngine` instance can run. */
export function engineSupportedChallenges(engine: FaceEngine | "face-api" | "mediapipe"): readonly ChallengeType[] {
  if (engine === "face-api") return FACE_API_SUPPORTED_CHALLENGES;
  if (engine === "mediapipe") return CHALLENGE_TYPES;
  return engine.supportedChallenges ?? CHALLENGE_TYPES;
}

export interface EngineChallengeSelection {
  /** The requested challenges the engine supports, in the requested order. */
  readonly challenges: readonly ChallengeType[];
  /** The requested challenges the engine does not support (dropped). */
  readonly unsupported: readonly ChallengeType[];
}

/**
 * Splits `requested` (default: every challenge) into the challenges `engine`
 * supports and the ones it doesn't.
 *
 * ```ts
 * filterChallengesForEngine(["blink", "smile"], "face-api");
 * // { challenges: ["smile"], unsupported: ["blink"] }
 * ```
 */
export function filterChallengesForEngine(
  requested: readonly ChallengeType[] | undefined,
  engine: FaceEngine | "face-api" | "mediapipe",
): EngineChallengeSelection {
  const supported = engineSupportedChallenges(engine);
  const challenges: ChallengeType[] = [];
  const unsupported: ChallengeType[] = [];
  for (const type of new Set(requested ?? CHALLENGE_TYPES)) {
    // Unknown names stay in `challenges`, so the challenge manager reports them as invalid.
    if (supported.includes(type) || !(CHALLENGE_TYPES as readonly string[]).includes(type)) challenges.push(type);
    else unsupported.push(type);
  }
  return { challenges, unsupported };
}

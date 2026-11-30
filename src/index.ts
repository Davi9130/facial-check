/**
 * Entry point: `facial-check`
 *
 * Programmatic, framework-agnostic API (e.g. `FacialCheck`, public types).
 * Symbols are added by the tasks that implement them.
 */
export * from "./pad";
export * from "./camera";
export type * from "./types";
export * from "./analysis";
export * from "./challenges";
export * from "./capture";
export {
  FACE_API_SUPPORTED_CHALLENGES,
  engineSupportedChallenges,
  filterChallengesForEngine,
  type EngineChallengeSelection,
} from "./engines/capabilities";
export { FacialCheck } from "./core/FacialCheck";
export { FacialSession, type FacialSessionDeps } from "./core/FacialSession";
export { FacialCheckError, isFacialCheckError } from "./core/FacialCheckError";

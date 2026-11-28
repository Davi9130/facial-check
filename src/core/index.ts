/**
 * Entry point: `facial-check/core`
 *
 * Building blocks of the SDK (e.g. `FaceEngine`, `FaceAnalyzer`, sessions, events).
 * Must not depend on React. Symbols are added by the tasks that implement them.
 */
export type * from "../types/face.types";
export { FaceEngineError, isFaceEngineError, type FaceEngine, type FaceEngineErrorCode } from "../engines/FaceEngine";
export {
  FaceApiEngine,
  FACE_API_MODEL_FILES,
  type FaceApiEngineOptions,
  type FaceApiLandmarkModel,
} from "../engines/FaceApiEngine";
export {
  FACE_API_SUPPORTED_CHALLENGES,
  engineSupportedChallenges,
  filterChallengesForEngine,
  type EngineChallengeSelection,
} from "../engines/capabilities";
export {
  MediaPipeEngine,
  MEDIAPIPE_MODEL_FILES,
  type MediaPipeDelegate,
  type MediaPipeEngineOptions,
} from "../engines/MediaPipeEngine";
export * from "../pad";
export * from "../camera";
export * from "../analysis";
export { EventEmitter, type Listener } from "./EventEmitter";
export * from "../challenges";
export { FacialCheck } from "./FacialCheck";
export { FacialSession, type FacialSessionDeps } from "./FacialSession";
export { FacialCheckError, isFacialCheckError } from "./FacialCheckError";
export { FACIAL_CHECK_DEFAULTS, resolveFacialCheckConfig, type ResolvedFacialCheckConfig } from "./FacialCheckConfig";

import type { FacialCheckConfig } from "facial-check";

/** Built-in engine names accepted by `engine` (`FacialCheckConfig["engine"]` minus custom instances). */
export type EngineName = Extract<FacialCheckConfig["engine"], string>;

/**
 * Base path the app is served from: `/` locally, `/<repo>/` on GitHub Pages
 * (set at build time with `BASE_PATH`, see vite.config.ts). Always ends with `/`.
 */
const BASE = import.meta.env.BASE_URL;

/**
 * Where the demo serves the model files (see `npm run setup`). Locally these
 * are the SDK defaults (`/models`, `/mediapipe/wasm`); under a sub-path they
 * follow it.
 */
export const engineOptions = {
  faceApi: { modelBaseUrl: `${BASE}models` },
  mediapipe: { modelAssetPath: `${BASE}models/face_landmarker.task`, wasmBaseUrl: `${BASE}mediapipe/wasm` },
} as const;

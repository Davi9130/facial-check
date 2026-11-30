# Changelog

All notable changes to `facial-check` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While in `0.x`, minor releases may contain breaking changes; they are called out explicitly.

## [Unreleased]

## [0.3.0] - 2026-11-30

Easier head turns with live guidance, a lighting check, more time for a movement under way, and optional captures (pictures, portrait, GIF and video) with configurable quality.

### Breaking

Defaults changed, and public types gained required members. While in `0.x`, these come in a minor release.

- **Head turns are measured from the user's own neutral pose.** `HeadPoseDetector` defaults to `baseline: "adaptive"` (bounded by `maxBaselineOffset`, 12°), arms a movement only while the head is still at rest, and uses yaw thresholds `enter: 16`, `exit: 8` (were `20` / `10`). Turns count sooner and with the camera off to the side. `baseline: "absolute"` with `yaw: { enter: 20, exit: 10 }` brings back the previous angles; the head still has to be still at rest to arm a movement, in both modes.
- **Lighting check on by default** (`lighting`). Sessions add the new face issues `too-dark` and `backlit` to `FaceAnalysis.issues`, which also makes `ready` `false` while they last. `lighting: false` turns it off.
- **Grace period on by default** (`graceMs: 2000`). An attempt whose movement is under way at `timeoutMs` now gets up to 2 s more before it fails with `timeout`. `graceMs: 0` restores the previous timing.
- **`<FaceLiveness haptics>` on by default**: a short vibration on phones when a challenge is completed. `haptics={false}` turns it off.
- `FaceAnalysisIssue` has two more members (`too-dark`, `backlit`). Exhaustive `Record<FaceAnalysisIssue, …>` maps need them.
- `LivenessTexts` has new required keys: `hints`, `timeLeft`, and `issues["too-dark"]` / `issues.backlit`. A complete custom `LivenessTexts` object needs them. Partial `texts`, `messages` and `registerLocale()` inputs fall back to pt-BR and need no change.
- `ChallengeProgress` has new fields `hint` and `remainingMs`. `FacialCheckResult` has a new field `captures`. Code that builds these objects by hand (mocks, tests) needs them.
- `SessionCamera.captureFrame()` now receives optional `CaptureFrameOptions`. Custom cameras that ignore the argument keep working.

### Added

**Guidance during the challenges**

- Live hints: `ChallengeHint` in `ChallengeStep.hint` and `ChallengeProgress.hint`. Head turns: `look-straight`, `keep-turning`, `wrong-direction`. `open-mouth` / `smile`: `relax-face`, `open-wider`, `smile-bigger`. `<FaceLiveness>` shows them, and `getInstruction({ hint })` returns them (`texts.hints`, in the three locales).
- `DirectionCue` component and `getTurnScreenSide()`: animated arrows at the side the head should turn to, following the preview mirroring. `<FaceLiveness>` shows them (`showDirectionCue`, `classNames.directionCue`).
- `ChallengeProgress.remainingMs`. `<FaceLiveness countdownMs>` (default `3000`) shows the last seconds of an attempt (`texts.timeLeft`, `classNames.countdown`).
- `<FaceLiveness voice>` and `useVoiceGuide()`: instructions read aloud with the Web Speech API (off by default).

**Lighting**

- `lighting` option: `FaceAnalysis.lighting` (`LightingAnalysis`), `LightingAnalyzer`, `LightingSampler` and `measureBrightness()`. The video is sampled into a 64 px canvas a few times per second and never kept. `getInstruction()` returns lighting problems as `notice` while a challenge runs, shown under the instruction.

**Captures** (`captures` option, off by default)

- One picture per completed challenge and an animated GIF built from them, returned as Blobs in `result.captures` (`FacialCheckCaptures`). New non-fatal error code `CAPTURE_ERROR`.
- `captures.portrait` (default `true`): the most frontal picture taken while the face was ready (`PortraitCapture`). It opens the GIF.
- `captures.video`: optional recording of the challenges with `MediaRecorder`, without audio and in memory only (`VideoCapture`). Settings: `quality`, `videoBitsPerSecond`, `mimeType` (falls back to a supported type), `maxDurationMs`. Helpers: `isVideoRecordingSupported()`, `pickVideoMimeType()`, `VIDEO_MIME_CANDIDATES`.
- Quality presets (`CaptureQuality`: `low`, `medium`, `high`; values in `CAPTURE_QUALITY_PRESETS`) for pictures (`captures.quality`), the GIF (`captures.gif.quality`) and the video (`captures.video.quality`). Explicit settings win over the preset. `captures.gif.colors` sets the GIF palette size (2–256).
- `encodeGif()`: dependency-free animated GIF encoder, with `colors`, `delayMs` and `loop`.

**Detectors**

- `HeadPoseDetector` options `baseline` and `maxBaselineOffset`. `HeadPoseDetectorResult.baseline`, `relative` and `still`. `TemporalTrigger.getPhase()`.
- `bench/gestures.bench.ts`: head-turn scenarios (short turn, camera off to the side, noisy landmarks) and a false-turn check when coming back from the other side.

**Example app**

- Liveness tab: "Modo debug" with live yaw, learned baseline, stillness, hint, mouth / smile / eye values, lighting and FPS, to calibrate thresholds on real faces. Capture quality selectors, video recording, portrait, GIF and video previews with download links, and a voice toggle.

### Fixed

- `<FaceLiveness>`: the progress ring around the oval now follows the movement live. It stayed at 0 until the challenge ended.
- CI: `@types/node` is now a direct dev dependency. It was only an optional peer of Vitest, so `npm ci` could skip it and `tsc` failed on `node:fs` in the tests.

## [0.2.0] - 2026-11-29

First version published to npm. `0.1.0` was tagged in the repository but never published, so the notes below are relative to it.

### Removed

- **Breaking:** the `head-tilt` challenge (`HeadTiltChallenge`, `CHALLENGES.HEAD_TILT`, its texts in the three locales). It was unreliable on phones. Passing `"head-tilt"` in `challenges` now throws `INVALID_CONFIG` explaining that it was removed (use `turn-left` / `turn-right`). `HeadPoseDetector` still detects `tilt-left` / `tilt-right` as standalone movements.

### Changed

- **One natural gesture completes a challenge.** Measured on synthetic MediaPipe-like sequences (`npm run bench`), a blink at 15 fps went from 0–14% to 100% recognized on the first try; open mouth, smile and head turn from 1–71% to 88–100% at 10–15 fps, with no false events at rest.
- `BlinkDetector`: no smoothing by default (`smoothing: 1`), a single closed frame between two open frames is enough (`minActiveFrames: 1`, `minRestFrames: 1`), thresholds relative to the user's own open-eye level by default (`thresholdMode: "relative"`, `closedRatio: 0.6`, `openRatio: 0.8`), `minConfidence: 0.25`. The absolute `closedOpenness` default is now `0.45`.
- `MouthDetector`, `SmileDetector`, `HeadPoseDetector`: confirmation by time (`minActiveMs: 100`, at least 2 frames) instead of frame count, smoothing `0.7` (was `0.5`), armed after 1 frame at rest (was 3), `minConfidence: 0.25` (was `0.3`). `MouthDetector` openness thresholds `0.35` / `0.2` (were `0.4` / `0.25`); `SmileDetector` `smileThreshold` `0.45` (was `0.5`).
- Challenge `progress` now rises while the movement approaches its threshold (up to 0.5) and while it is held (0.5 → 0.99), instead of staying at 0 until the threshold is crossed. `HeadPoseDetectorResult.activeMovement` is also set for an armed movement that is already moving.
- `minActiveFrames` accepts `1` (the minimum was `2`).
- The session frame-rate limit tolerates 2 ms of jitter, so frames 33 ms apart are processed at 30 fps instead of 15.

### Added

- `blinkMaxFps` (default `30`): processing rate while the `blink` challenge is active.
- `minActiveMs` on every detector, `thresholdMode` / `closedRatio` / `openRatio` and `openEyeLevel` on `BlinkDetector`, `REMOVED_CHALLENGES`.
- `bench/gestures.bench.ts`: attempts and latency until each gesture is recognized, at 10 / 15 / 30 fps.

- i18n for every text of the React components. Built-in locales `pt-BR` (default), `en` and `es`, exported as `ptBR`, `en`, `es` and `locales`.
- `locale` prop (`"pt-BR"`, `"en"`, `"es"`, a registered code or `"auto"`) and `messages` prop on `FaceLiveness`, `ChallengeInstructions`, `LivenessProgress` and `FaceCamera`. The partial `texts` prop now applies on top of the chosen locale.
- `registerLocale()` / `unregisterLocale()` for extra locales. Missing keys fall back to pt-BR; codes fall back to the base language (`en-US` → `en`).
- `FacialCheckProvider` to set `locale` / `texts` / `messages` for a whole tree (local props take precedence), plus `useLivenessTexts()` and `useFacialCheckConfig()` for custom UIs.
- `resolveTexts(texts, { locale, messages })`, `getLocaleTexts()`, `resolveLocale()`, `mergeTexts()` and `formatText()` helpers.
- `LivenessTexts.cameraLabel`: the accessible label of the camera preview, which was hardcoded in `FaceCamera`.
- Typed themes: `FacialCheckTheme`, `defaultTheme` (the current look), `darkTheme`, `createTheme(partial, base?)`, `themeToCssVars()` and `useFacialCheckTheme()`. `theme` prop on `FaceLiveness`, `FaceCamera`, `FaceGuide`, `ChallengeInstructions`, `LivenessProgress` and `FacialCheckProvider` (props > provider > default), applied as `--fc-*` CSS variables.
- New CSS variables `--fc-on-primary`, `--fc-on-overlay`, `--fc-guide-color`, `--fc-guide-width` and `--fc-guide-dash`, with defaults equal to the previous hardcoded values.
- `layout="fullscreen"` on `FaceLiveness`: the camera fills the screen, the oval is centered and the instructions are shown over it.
- `logo` (React node or `{ src, alt, height? }`) and `logoPosition` (`"bottom"` / `"top"`) on `FaceLiveness`.
- `FaceGuide` `fit` prop (`"cover"` default, `"contain"`).

### Changed

- The oval line width and dash of `FaceGuide` are now set through inline styles that read `--fc-guide-width` / `--fc-guide-dash`. Same look; a CSS rule on `.fc-guide__frame` that set `stroke-width` needs to set `--fc-guide-width` instead.
- `LivenessTexts` gained the `cameraLabel` key. Code that builds a complete `LivenessTexts` object by hand needs to add it; partial `texts` overrides are unaffected. Default texts and behavior are unchanged.

## [0.1.0] - 2026-11-27

First release (tagged in the repository; not published to npm).

### Added

#### Package

- Public entry points `facial-check`, `facial-check/react`, `facial-check/core` and `facial-check/detectors`, each published as ESM and CommonJS with type declarations (`.d.ts` / `.d.cts`). The package targets ES2022 and is marked `sideEffects: false`.
- `face-api.js@0.22.2` and `@mediapipe/tasks-vision` are regular dependencies. React and React DOM (>= 18) are optional peer dependencies and are never bundled.
- The npm tarball contains only `dist/`, `README.md` and `LICENSE`. `prepublishOnly` runs lint, typecheck, tests with coverage, build, and the export checks (publint and arethetypeswrong).

#### Camera

- `CameraManager`: `getUserMedia` capture that prefers the front camera, with configurable resolution and FPS, a specific `deviceId`, and fallback to any camera. It can check permissions through the Permissions API, attach to a `<video>` (muted, inline) and capture frames. It always stops its tracks and reports when the camera ends on its own.
- `CameraError` with standard codes: `PERMISSION_DENIED`, `NOT_FOUND`, `NOT_READABLE`, `OVERCONSTRAINED`, `INSECURE_CONTEXT`, `NOT_SUPPORTED`, `UNKNOWN`.

#### Engines

- `FaceEngine` contract and engine-agnostic result types (`FaceDetectionResult`): a normalized box, landmarks grouped by region, and optional blendshapes and head pose. Exported from `facial-check/core`.
- `FaceApiEngine`: face-api.js 0.22.2 engine (TinyFaceDetector, plus the full or tiny 68-point landmarks). The model URL is configurable, the library loads lazily, and each instance has its own networks.
- `MediaPipeEngine`: MediaPipe Tasks Vision `FaceLandmarker` engine in `VIDEO` mode. It adds blendshapes and head pose (yaw, pitch and roll from the transformation matrix) and maps the mesh to the 68-point regions. The wasm and model paths are configurable. It has a `maxFps` limit, never reprocesses the same video frame, and falls back from GPU to CPU.
- `FaceEngineError` with codes `MODEL_LOAD_FAILED`, `NOT_LOADED` and `DETECTION_FAILED`. `FACE_API_MODEL_FILES` and `MEDIAPIPE_MODEL_FILES` list the model files.

#### Analysis and detectors

- `FaceAnalyzer`, `EyeAnalyzer`, `MouthAnalyzer` and `HeadPoseAnalyzer` cover face presence, position against a guide, distance, visibility, temporal stability, eye openness (EAR), mouth openness (MAR), smile score and head pose. They report the issues `no-face`, `multiple-faces`, `not-centered`, `too-close`, `too-far`, `partially-visible` and `unstable`.
- Movement detectors in `facial-check/detectors`:
  - `BlinkDetector` uses EAR or eye openness, and needs open → closed → open within `maxClosedMs`.
  - `MouthDetector` uses MAR or `jawOpen`.
  - `SmileDetector` uses the smile score.
  - `HeadPoseDetector` detects turn, look and tilt, in the subject's own directions.
- Every detector smooths the signal (EMA) and uses hysteresis thresholds. It needs a neutral face first and at least 2 frames past the threshold, and gives each event a 0–1 confidence.

#### Challenges

- `ChallengeManager` with the catalog `blink`, `open-mouth`, `smile`, `turn-left`, `turn-right` and `head-tilt`. Each challenge is validated by its movement detector.
- `ChallengeRandomizer` picks a random order per session. The RNG is injectable, and the same sequence never comes twice in a row.
- Per-attempt timeout, a face-lost limit, retries, per-challenge state (`pending` → `active` → `completed` / `failed` / `timeout`), progress, and events tagged with the `sessionId`. The manager is driven by frames and uses no timers. It doesn't depend on PAD or React.

#### PAD

- The `PresentationAttackDetector` and `PadProvider` contracts. Statuses are `NO_ATTACK_DETECTED`, `PRESENTATION_ATTACK` and `INCONCLUSIVE`.
- The detector fails safe: errors, timeouts, cancellations and invalid answers become `INCONCLUSIVE`.
- Results are aggregated with the `strict` policy. The detector keeps a bounded in-memory history of results and accepts an `AbortSignal`.
- `NoopPadProvider` is a placeholder that always answers `INCONCLUSIVE`.

#### Sessions and programmatic API

- `FacialCheck` provides `initialize()`, `start()`, `stop()`, `destroy()`, `getStatus()`, `getResults()` and `attachVideo()`, plus typed `on` / `once` / `off` for the events `faceDetected`, `frame`, `challengeStarted`, `challengeCompleted`, `challengeFailed`, `progress`, `completed`, `error` and `statusChange`.
- `FacialSession` runs one session (id and timestamps): camera → engine → `FaceAnalyzer` → `ChallengeManager`, then the optional PAD on up to `pad.maxFrames` in-memory frames. The camera is released as soon as the session ends. Challenge results and the PAD verdict are reported separately.
- `FacialCheckError` with codes `CAMERA_ERROR`, `ENGINE_ERROR`, `PAD_ERROR`, `INVALID_CONFIG`, `INVALID_STATE`, `DESTROYED` and `UNKNOWN`.
- `EventEmitter`: a small typed event emitter.

#### React

- Headless hooks:
  - `useFacialCheck` runs the full flow.
  - `useFaceCamera` handles the camera.
  - `useFaceDetection` runs the engine and analyzer loop.
  - `useLivenessChallenges` drives the challenge engine from frames you feed it.
- Each hook initializes once per mounted component (StrictMode-safe) and releases its resources on unmount.
- Components:
  - `FaceLiveness` is the complete flow: preview, face frame, dynamic instructions, progress, per-challenge feedback, and loading, success, failure and error screens.
  - `FaceCamera`, `FaceGuide`, `ChallengeInstructions` and `LivenessProgress` are the building blocks.
- Customization: pt-BR texts that can be overridden, CSS custom properties (`--fc-*`), `className` / `classNames`, `unstyled`, and render props.

#### Quality, examples and docs

- Vitest suites cover unit, integration (full pipeline), detector, challenge engine, camera lifecycle, PAD and entry point tests, with coverage thresholds. Package compatibility (ESM/CJS, types under `node16` resolution) is checked with publint and arethetypeswrong. The repository also has benchmarks and a manual evaluation plan against photos, videos and screens (`tests/scenarios/README.md`). CI runs on Node 22 and 24.
- `examples/react` is a Vite + React demo with six examples: basic detection, face capture, challenges, full liveness, headless, and PAD integration.
- The README covers installation, requirements, configuration, model loading, the programmatic, React and headless APIs, challenges, events, PAD, errors, limitations, security and privacy (LGPD, biometric data, image retention), and the licenses of models and dependencies.

[Unreleased]: https://github.com/Davi9130/facial-check/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/Davi9130/facial-check/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Davi9130/facial-check/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Davi9130/facial-check/releases/tag/v0.1.0

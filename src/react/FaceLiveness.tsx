import { isValidElement, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { isCameraError } from "../camera/CameraErrors";
import type { FaceAnalysis, FaceAnalysisIssue } from "../types/analysis.types";
import type { ChallengeCompletedEvent, ChallengeFailedEvent } from "../types/challenge.types";
import type { FacialCheckResult } from "../types/session.types";
import { ChallengeInstructions, getInstruction, type ChallengeFeedback } from "./ChallengeInstructions";
import { useVoiceGuide, type VoiceGuideOptions } from "./useVoiceGuide";
import { DirectionCue } from "./DirectionCue";
import { FaceCamera } from "./FaceCamera";
import { FaceGuide, type FaceGuideState } from "./FaceGuide";
import { useFacialCheck, type FacialCheckHookError, type UseFacialCheckOptions, type UseFacialCheckResult } from "./hooks";
import { LivenessProgress } from "./LivenessProgress";
import { buttonStyle, cssVar, cx, sx } from "./styles";
import { ThemeScope, useFacialCheckConfig, useLivenessTexts, useThemeVars, type FacialCheckConfigValue } from "./FacialCheckProvider";
import { formatText, resolveLocale, resolveTexts, type LivenessTexts } from "./texts";

/** Screen shown by `FaceLiveness`, exposed as `data-phase` on the root element. */
export type LivenessPhase = "start" | "loading" | "capture" | "analyzing" | "success" | "failure" | "error";

/** Everything a render prop receives. */
export interface FaceLivenessRenderState extends UseFacialCheckResult {
  phase: LivenessPhase;
  /** Live face issues of the last frame. */
  liveIssues: readonly FaceAnalysisIssue[];
  feedback: ChallengeFeedback;
  texts: LivenessTexts;
  /** Starts a new session (same as `start`). */
  retry: () => Promise<void>;
}

/** Class names of the inner parts, for CSS customization. */
export interface FaceLivenessClassNames {
  camera?: string | undefined;
  guide?: string | undefined;
  /** Arrows showing where to turn the head (`turn-left` / `turn-right`). */
  directionCue?: string | undefined;
  /** Countdown of the last seconds of an attempt. */
  countdown?: string | undefined;
  instructions?: string | undefined;
  progress?: string | undefined;
  overlay?: string | undefined;
  actions?: string | undefined;
  button?: string | undefined;
  logo?: string | undefined;
  /** Instruction / action panels of the fullscreen layout. */
  panel?: string | undefined;
}

/** Layout of `FaceLiveness`, exposed as `data-layout` on the root element. */
export type FaceLivenessLayout = "card" | "fullscreen";

/** Logo given as an image. */
export interface FaceLivenessLogoImage {
  src: string;
  alt: string;
  /** Height of the image (number = px). Default: `32`. */
  height?: number | string | undefined;
}

/** Logo: any React node, or an image description. */
export type FaceLivenessLogo = ReactNode | FaceLivenessLogoImage;

function isLogoImage(logo: FaceLivenessLogo): logo is FaceLivenessLogoImage {
  return typeof logo === "object" && logo !== null && !isValidElement(logo) && !Array.isArray(logo) && "src" in logo;
}

export interface FaceLivenessProps extends UseFacialCheckOptions, FacialCheckConfigValue {
  className?: string | undefined;
  style?: CSSProperties | undefined;
  classNames?: FaceLivenessClassNames | undefined;
  /** Drop the default inline styles: style everything from `className` / `classNames`. */
  unstyled?: boolean | undefined;
  /** Mirror the camera preview. Default: `true`. */
  mirrored?: boolean | undefined;
  /** Show the progress bar. Default: `true`. */
  showProgress?: boolean | undefined;
  /** How long the per-challenge feedback stays visible, in ms. Default: `900`. */
  feedbackMs?: number | undefined;
  /** Show animated arrows at the side the head should turn to (turn challenges). Default: `true`. */
  showDirectionCue?: boolean | undefined;
  /** Vibrate briefly when a challenge is completed (phones that support `navigator.vibrate`). Default: `true`. */
  haptics?: boolean | undefined;
  /** Show a countdown in the last seconds of an attempt (ms; `0` hides it). Default: `3000`. */
  countdownMs?: number | undefined;
  /**
   * Read the instructions aloud with the browser's speech synthesis
   * (`true` or settings). Useful for low vision, and on phones where the
   * screen is hard to read while turning the head. Default: `false`.
   */
  voice?: boolean | VoiceGuideOptions | undefined;
  /** Replaces the start screen content (shown before the first session). */
  renderStart?: (state: FaceLivenessRenderState) => ReactNode;
  /** Replaces the success screen content. */
  renderSuccess?: (result: FacialCheckResult, state: FaceLivenessRenderState) => ReactNode;
  /** Replaces the failure screen content (a challenge failed). */
  renderFailure?: (result: FacialCheckResult | null, state: FaceLivenessRenderState) => ReactNode;
  /** Replaces the error screen content (camera, engine, …). */
  renderError?: (error: FacialCheckHookError | null, state: FaceLivenessRenderState) => ReactNode;
  /** Replaces the loading content. */
  renderLoading?: (state: FaceLivenessRenderState) => ReactNode;
  /**
   * `"card"` (default): the camera in a card with the instructions below it.
   * `"fullscreen"`: the camera fills the screen (fixed, `inset: 0`), with the
   * oval centered and the instructions and logo laid over it.
   */
  layout?: FaceLivenessLayout | undefined;
  /** Brand logo: a React node, or `{ src, alt, height? }`. Nothing is rendered without it. */
  logo?: FaceLivenessLogo | undefined;
  /** Where the logo goes. Default: `"bottom"`. It never overlaps the oval or the instructions. */
  logoPosition?: "top" | "bottom" | undefined;
  /** Extra content drawn over the camera (e.g. a custom guide). */
  children?: (state: FaceLivenessRenderState) => ReactNode;
}

/** Message of an error, using the configured texts. Permission denied has its own message. */
export function getErrorMessage(error: FacialCheckHookError | null, texts: LivenessTexts = resolveTexts()): string {
  if (!error) return texts.genericError;
  if (error.code === "CAMERA_ERROR") {
    const cause = isCameraError(error.cause) ? error.cause : null;
    if (cause?.code === "PERMISSION_DENIED") return texts.permissionDenied;
    if (cause?.code === "NOT_FOUND") return texts.cameraNotFound;
    return texts.cameraError;
  }
  if (error.code === "ENGINE_ERROR") return texts.engineError;
  return texts.genericError;
}

/** Whether the error comes from a denied camera permission. */
export function isPermissionDenied(error: FacialCheckHookError | null): boolean {
  return !!error && error.code === "CAMERA_ERROR" && isCameraError(error.cause) && error.cause.code === "PERMISSION_DENIED";
}

function toPhase(state: UseFacialCheckResult): LivenessPhase {
  switch (state.status) {
    case "initializing":
    case "starting":
      return "loading";
    case "waiting-face":
    case "running":
      return "capture";
    case "analyzing-pad":
      return "analyzing";
    case "completed":
      return "success";
    case "failed":
      return "failure";
    case "error":
      return "error";
    default:
      return state.error ? "error" : "start";
  }
}

function vibrate(ms: number): void {
  try {
    (globalThis.navigator as (Navigator & { vibrate?: (pattern: number) => boolean }) | undefined)?.vibrate?.(ms);
  } catch {
    // Not supported or blocked (e.g. no user activation): ignore.
  }
}

const BLOCKING: readonly FaceAnalysisIssue[] = ["no-face", "multiple-faces", "partially-visible"];

function toGuideState(phase: LivenessPhase, state: UseFacialCheckResult, issues: readonly FaceAnalysisIssue[], feedback: ChallengeFeedback): FaceGuideState {
  if (phase === "success") return "success";
  if (phase === "failure" || phase === "error") return "error";
  if (phase !== "capture") return "idle";
  if (feedback === "done") return "success";
  if (!state.faceDetected || issues.includes("no-face")) return "searching";
  if (state.status === "waiting-face") return issues.length > 0 ? "adjust" : "ready";
  return issues.some((i) => BLOCKING.includes(i)) ? "adjust" : "ready";
}

const sameIssues = (a: readonly FaceAnalysisIssue[], b: readonly FaceAnalysisIssue[]) =>
  a.length === b.length && a.every((issue, i) => issue === b[i]);

/**
 * Complete Face Liveness flow: camera preview, face frame, dynamic
 * instructions, progress, per-challenge feedback, loading and error states.
 *
 * ```tsx
 * <FaceLiveness
 *   challenges={["blink", "open-mouth", "turn-left", "turn-right"]}
 *   randomChallenges
 *   onSuccess={(result) => console.log(result)}
 *   onError={(error) => console.error(error)}
 * />
 * ```
 *
 * The configuration (challenges, engine, camera…) is read when the component
 * mounts; change its `key` to apply a new one. Callbacks can change freely.
 */
export function FaceLiveness(props: FaceLivenessProps) {
  const {
    texts: textsInput,
    locale,
    messages,
    theme,
    layout = "card",
    logo,
    logoPosition = "bottom",
    className,
    style,
    classNames = {},
    unstyled,
    mirrored = true,
    showProgress = true,
    feedbackMs = 900,
    showDirectionCue = true,
    haptics = true,
    countdownMs = 3000,
    voice,
    renderStart,
    renderSuccess,
    renderFailure,
    renderError,
    renderLoading,
    children,
    ...options
  } = props;
  const texts = useLivenessTexts({ texts: textsInput, locale, messages });
  const providerConfig = useFacialCheckConfig();
  const voiceLang = resolveLocale(locale ?? providerConfig.locale, { ...providerConfig.messages, ...messages });
  const { theme: resolvedTheme, vars: themeVars } = useThemeVars(theme);
  const fullscreen = layout === "fullscreen";

  const [liveIssues, setLiveIssues] = useState<readonly FaceAnalysisIssue[]>([]);
  const [feedback, setFeedback] = useState<ChallengeFeedback>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback(
    (value: Exclude<ChallengeFeedback, null>, ms: number) => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      setFeedback(value);
      feedbackTimer.current = setTimeout(() => {
        feedbackTimer.current = null;
        setFeedback(null);
      }, ms);
    },
    [],
  );
  useEffect(
    () => () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    },
    [],
  );

  const { onFrame, onChallengeCompleted, onChallengeFailed } = options;
  const state = useFacialCheck({
    ...options,
    onFrame: (analysis: FaceAnalysis) => {
      // Re-render only when the issues change, not on every frame.
      setLiveIssues((prev) => (sameIssues(prev, analysis.issues) ? prev : analysis.issues));
      onFrame?.(analysis);
    },
    onChallengeCompleted: (event: ChallengeCompletedEvent) => {
      showFeedback("done", feedbackMs);
      if (haptics) vibrate(35);
      onChallengeCompleted?.(event);
    },
    onChallengeFailed: (event: ChallengeFailedEvent) => {
      if (event.willRetry) showFeedback("retry", feedbackMs * 2);
      onChallengeFailed?.(event);
    },
  });

  const phase = toPhase(state);
  const issues = phase === "capture" ? liveIssues : [];
  const renderState: FaceLivenessRenderState = { ...state, phase, liveIssues: issues, feedback, texts, retry: state.start };
  const guideState = toGuideState(phase, state, issues, feedback);
  // Live progress of the active challenge (the `challenge` snapshot only changes on challenge events).
  const challengeProgress =
    state.challenge?.status === "active" ? (state.progressDetails?.challengeProgress ?? state.challenge.progress) : undefined;
  const hint = phase === "capture" && feedback === null ? (state.progressDetails?.hint ?? null) : null;
  const spoken =
    phase === "capture"
      ? getInstruction({ status: state.status, challenge: state.currentChallenge, faceIssues: issues, feedback, hint }, texts).text
      : phase === "success"
        ? texts.success
        : phase === "failure"
          ? texts.failure
          : null;
  useVoiceGuide(spoken, voice, voiceLang === "auto" ? "pt-BR" : voiceLang);
  const remainingMs = state.status === "running" && feedback === null ? (state.progressDetails?.remainingMs ?? null) : null;
  const countdown =
    remainingMs !== null && countdownMs > 0 && remainingMs <= countdownMs ? (
      <span
        className={cx("fc-liveness__countdown", classNames.countdown)}
        aria-hidden="true"
        style={sx({ fontSize: "0.8125rem", color: cssVar.muted, fontVariantNumeric: "tabular-nums" }, undefined, unstyled)}
      >
        {formatText(texts.timeLeft, { seconds: Math.max(1, Math.ceil(remainingMs / 1000)) })}
      </span>
    ) : null;
  const cue =
    showDirectionCue && phase === "capture" && state.status === "running" && feedback === null ? (
      <DirectionCue
        challenge={state.currentChallenge}
        mirrored={mirrored}
        hint={hint}
        progress={challengeProgress}
        className={classNames.directionCue}
        unstyled={unstyled}
      />
    ) : null;

  const start = () => {
    setLiveIssues([]);
    setFeedback(null);
    void state.start();
  };

  const button = (label: string) => (
    <button type="button" className={cx("fc-liveness__button", classNames.button)} style={sx(buttonStyle, undefined, unstyled)} onClick={start}>
      {label}
    </button>
  );

  const overlay = (content: ReactNode, tone: "neutral" | "success" | "error" = "neutral") => (
    <div
      className={cx("fc-liveness__overlay", classNames.overlay)}
      data-tone={tone}
      style={sx(
        {
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "0.75rem",
          padding: "1.5rem",
          textAlign: "center",
          color: cssVar.onOverlay,
          background: cssVar.overlay,
        },
        undefined,
        unstyled,
      )}
    >
      {content}
    </div>
  );

  let cameraOverlay: ReactNode = null;
  let below: ReactNode = null;

  switch (phase) {
    case "start":
      below = renderStart ? (
        renderStart(renderState)
      ) : (
        <>
          <p className="fc-liveness__description" style={unstyled ? undefined : { margin: 0, textAlign: "center", color: cssVar.muted }}>
            {state.status === "stopped" ? texts.stopped : texts.description}
          </p>
          {button(state.status === "stopped" ? texts.retry : texts.start)}
        </>
      );
      break;
    case "loading":
      cameraOverlay = overlay(
        renderLoading ? (
          renderLoading(renderState)
        ) : (
          <>
            <Spinner unstyled={unstyled} />
            <span>{state.status === "starting" ? texts.openingCamera : texts.loading}</span>
          </>
        ),
      );
      break;
    case "capture":
      below = (
        <>
          <ChallengeInstructions
            className={classNames.instructions}
            status={state.status}
            challenge={state.currentChallenge}
            faceIssues={issues}
            feedback={feedback}
            hint={hint}
            texts={texts}
            unstyled={unstyled}
          />
          {countdown}
          {showProgress && (
            <LivenessProgress
              className={classNames.progress}
              progress={state.progress}
              total={state.progressDetails?.total}
              completed={state.progressDetails?.completed}
              showSteps={state.progressDetails !== null}
              texts={texts}
              unstyled={unstyled}
            />
          )}
        </>
      );
      break;
    case "analyzing":
      cameraOverlay = overlay(
        <>
          <Spinner unstyled={unstyled} />
          <span>{texts.analyzing}</span>
        </>,
      );
      break;
    case "success":
      cameraOverlay = overlay(<strong style={{ fontSize: "1.25rem" }}>{texts.success}</strong>, "success");
      below = state.result && renderSuccess ? renderSuccess(state.result, renderState) : null;
      break;
    case "failure":
      cameraOverlay = overlay(<strong style={{ fontSize: "1.125rem" }}>{texts.failure}</strong>, "error");
      below = renderFailure ? renderFailure(state.result, renderState) : button(texts.retry);
      break;
    case "error":
      cameraOverlay = overlay(
        <span role="alert" className="fc-liveness__error" data-permission-denied={isPermissionDenied(state.error) || undefined}>
          {getErrorMessage(state.error, texts)}
        </span>,
        "error",
      );
      below = renderError ? renderError(state.error, renderState) : button(texts.retry);
      break;
  }

  const logoNode = logo === undefined || logo === null || logo === false ? null : (
    <div
      className={cx("fc-liveness__logo", classNames.logo)}
      data-position={logoPosition}
      style={sx(
        { display: "flex", justifyContent: "center", alignItems: "center", flexShrink: 0, width: "100%", ...(fullscreen ? { position: "relative", zIndex: 1, color: cssVar.onOverlay } : null) },
        undefined,
        unstyled,
      )}
    >
      {isLogoImage(logo) ? (
        <img
          src={logo.src}
          alt={logo.alt}
          style={
            unstyled
              ? logo.height === undefined
                ? undefined
                : { height: logo.height }
              : { display: "block", height: logo.height ?? 32, width: "auto", maxWidth: "100%", objectFit: "contain" }
          }
        />
      ) : (
        logo
      )}
    </div>
  );

  const actionsStyle: CSSProperties = { display: "flex", flexDirection: "column", alignItems: "center", gap: "0.75rem", width: "100%" };

  if (fullscreen) {
    const panelStyle: CSSProperties = {
      position: "relative",
      zIndex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: "0.75rem",
      width: "100%",
      maxWidth: "28rem",
      alignSelf: "center",
      boxSizing: "border-box",
      padding: "0.75rem 1rem",
      borderRadius: cssVar.radius,
      background: cssVar.background,
      color: cssVar.text,
      boxShadow: "0 4px 24px rgba(0, 0, 0, 0.25)",
    };
    const panel = (kind: "instructions" | "actions", content: ReactNode) => (
      <div className={cx("fc-liveness__panel", `fc-liveness__${kind}`, classNames.panel, kind === "actions" && classNames.actions)} style={sx(panelStyle, undefined, unstyled)}>
        {content}
      </div>
    );
    const rootFullscreen: CSSProperties = {
      position: "fixed",
      inset: 0,
      zIndex: 1000,
      width: "100%",
      height: "100%",
      margin: 0,
      overflow: "hidden",
      boxSizing: "border-box",
      fontFamily: cssVar.font,
      color: cssVar.text,
      background: "#000",
      ...themeVars,
    };
    const stageStyle: CSSProperties = {
      position: "absolute",
      inset: 0,
      display: "flex",
      flexDirection: "column",
      gap: "1rem",
      boxSizing: "border-box",
      padding:
        "max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left))",
    };
    return (
      <ThemeScope value={resolvedTheme}>
        <section
          className={cx("fc-liveness", className)}
          style={sx(rootFullscreen, style, unstyled)}
          data-phase={phase}
          data-status={state.status}
          data-layout="fullscreen"
          aria-label={texts.title}
        >
          <FaceCamera
            videoRef={state.videoRef}
            mirrored={mirrored}
            label={texts.cameraLabel}
            className={classNames.camera}
            style={unstyled ? undefined : { position: "absolute", inset: 0, height: "100%", aspectRatio: "auto", borderRadius: 0 }}
            unstyled={unstyled}
          >
            <div className="fc-liveness__stage" style={sx(stageStyle, undefined, unstyled)}>
              {logoPosition === "top" && logoNode}
              {phase === "capture" && panel("instructions", below)}
              <div className="fc-liveness__frame" style={sx({ position: "relative", flex: "1 1 auto", minHeight: 0 }, undefined, unstyled)}>
                <FaceGuide state={guideState} progress={challengeProgress} fit="contain" className={classNames.guide} unstyled={unstyled} />
                {cue}
                {children?.(renderState)}
              </div>
              {cameraOverlay}
              {phase !== "capture" && below !== null && panel("actions", below)}
              {logoPosition === "bottom" && logoNode}
            </div>
          </FaceCamera>
        </section>
      </ThemeScope>
    );
  }

  const rootStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "1rem",
    width: "100%",
    maxWidth: cssVar.maxWidth,
    marginInline: "auto",
    boxSizing: "border-box",
    padding: "1rem",
    fontFamily: cssVar.font,
    color: cssVar.text,
    background: cssVar.background,
    ...themeVars,
  };

  return (
    <ThemeScope value={resolvedTheme}>
      <section
        className={cx("fc-liveness", className)}
        style={sx(rootStyle, style, unstyled)}
        data-phase={phase}
        data-status={state.status}
        data-layout="card"
        aria-label={texts.title}
      >
        {logoPosition === "top" && logoNode}
        <FaceCamera videoRef={state.videoRef} mirrored={mirrored} label={texts.cameraLabel} className={classNames.camera} unstyled={unstyled}>
          <FaceGuide state={guideState} progress={challengeProgress} className={classNames.guide} unstyled={unstyled} />
          {cue}
          {cameraOverlay}
          {children?.(renderState)}
        </FaceCamera>
        {below !== null && (
          <div className={cx("fc-liveness__actions", classNames.actions)} style={sx(actionsStyle, undefined, unstyled)}>
            {below}
          </div>
        )}
        {logoPosition === "bottom" && logoNode}
      </section>
    </ThemeScope>
  );
}

function Spinner({ unstyled }: { unstyled: boolean | undefined }) {
  return (
    <>
      {!unstyled && <style>{"@keyframes fc-spin{to{transform:rotate(360deg)}}"}</style>}
      <span className="fc-liveness__spinner" aria-hidden="true" style={unstyled ? undefined : spinnerStyle} />
    </>
  );
}

const spinnerStyle: CSSProperties = {
  width: "32px",
  height: "32px",
  borderRadius: "50%",
  border: "3px solid rgba(255, 255, 255, 0.35)",
  borderTopColor: cssVar.onOverlay,
  animation: "fc-spin 0.8s linear infinite",
};

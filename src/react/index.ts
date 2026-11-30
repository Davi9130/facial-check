/**
 * Entry point: `facial-check/react`
 *
 * React components and hooks (e.g. `FaceLiveness`, `useFacialCheck`).
 * React is a peer dependency and is never bundled.
 * Symbols are added by the tasks that implement them.
 */
// TASK 11 — headless hooks
export * from "./hooks";
// TASK 10 — components
export { FaceLiveness, getErrorMessage, isPermissionDenied } from "./FaceLiveness";
export type { FaceLivenessClassNames, FaceLivenessProps, FaceLivenessRenderState, LivenessPhase } from "./FaceLiveness";
export { FaceCamera, type FaceCameraProps } from "./FaceCamera";
export { FaceGuide, type FaceGuideProps, type FaceGuideState } from "./FaceGuide";
export { ChallengeInstructions, getInstruction } from "./ChallengeInstructions";
export type { ChallengeFeedback, ChallengeInstructionsProps, Instruction, InstructionInput, InstructionTone } from "./ChallengeInstructions";
export { LivenessProgress, type LivenessProgressProps } from "./LivenessProgress";
export { DirectionCue, getTurnScreenSide, type DirectionCueProps, type ScreenSide } from "./DirectionCue";
export { useVoiceGuide, type VoiceGuideOptions } from "./useVoiceGuide";
// i18n — texts, locales and provider
export {
  DEFAULT_LOCALE,
  DEFAULT_TEXTS,
  formatText,
  getLocaleTexts,
  mergeTexts,
  registerLocale,
  resolveLocale,
  resolveTexts,
  unregisterLocale,
} from "./texts";
export type { LivenessLocale, LivenessTexts, LivenessTextsInput, LivenessTextsOptions, LocaleMessages } from "./texts";
export { en, es, locales, ptBR, type BuiltinLocale } from "./locales";
export { FacialCheckProvider, useFacialCheckConfig, useLivenessTexts } from "./FacialCheckProvider";
export type { FacialCheckConfigValue, FacialCheckProviderProps } from "./FacialCheckProvider";
// Theme, layout and logo
export { createTheme, darkTheme, defaultTheme, themeStyle, themeToCssVars } from "./theme";
export type { FaceGuideLineStyle, FacialCheckTheme, FacialCheckThemeColors, FacialCheckThemeGuide, FacialCheckThemeInput } from "./theme";
export { useFacialCheckTheme } from "./FacialCheckProvider";
export type { FaceLivenessLayout, FaceLivenessLogo, FaceLivenessLogoImage } from "./FaceLiveness";

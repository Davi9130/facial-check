import type { CSSProperties } from "react";

/** Line style of the face frame (oval). */
export type FaceGuideLineStyle = "solid" | "dashed" | "dotted";

/** Color tokens of the theme. Any CSS color is accepted. */
export interface FacialCheckThemeColors {
  /** Main color: buttons, the frame when the face is ready, action instructions. */
  primary: string;
  /** Text and icons drawn on `primary` (button label). */
  onPrimary: string;
  /** Challenge done, progress bar and success state. */
  success: string;
  /** Face adjustments ("move closer", "center your face"…). */
  warning: string;
  /** Errors and failed sessions. */
  error: string;
  /** Main text. */
  text: string;
  /** Secondary text (description, step label). */
  muted: string;
  /** Background of the component (and of the instruction panels in fullscreen). */
  background: string;
  /** Dimmed area around the oval and the loading / result screens over the camera. */
  overlay: string;
  /** Text and spinner drawn on `overlay`. */
  onOverlay: string;
  /** Empty part of the progress bar. */
  track: string;
}

/** Face frame (oval) drawn over the camera. */
export interface FacialCheckThemeGuide {
  /** Color of the frame while no face is ready (idle / searching). */
  color: string;
  /** Line width, in units of the 300×400 frame (the camera is 300 units wide). */
  width: number;
  /** Line style. While searching for a face the frame is always dashed. */
  style: FaceGuideLineStyle;
}

/** Visual theme of the `facial-check/react` components. */
export interface FacialCheckTheme {
  colors: FacialCheckThemeColors;
  /** Border radius of the camera (card layout) and panels. */
  radius: string;
  /** Font family. */
  font: string;
  /** Max width of the card layout. */
  maxWidth: string;
  guide: FacialCheckThemeGuide;
}

/** Partial theme: every token is optional and falls back to the base theme. */
/** Every key optional, `undefined` allowed (ignored when merging). */
type Optional<T> = { [K in keyof T]?: T[K] | undefined };

export interface FacialCheckThemeInput {
  colors?: Optional<FacialCheckThemeColors> | undefined;
  radius?: string | undefined;
  font?: string | undefined;
  maxWidth?: string | undefined;
  guide?: Optional<FacialCheckThemeGuide> | undefined;
}

/** Default theme: the look of the components when no theme is given. */
export const defaultTheme: FacialCheckTheme = Object.freeze({
  colors: Object.freeze({
    primary: "#2563eb",
    onPrimary: "#ffffff",
    success: "#16a34a",
    warning: "#d97706",
    error: "#dc2626",
    text: "#111827",
    muted: "#6b7280",
    background: "#ffffff",
    overlay: "rgba(17, 24, 39, 0.55)",
    onOverlay: "#ffffff",
    track: "#e5e7eb",
  }),
  radius: "16px",
  font: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  maxWidth: "480px",
  guide: Object.freeze({ color: "rgba(255, 255, 255, 0.85)", width: 4, style: "solid" as FaceGuideLineStyle }),
}) as FacialCheckTheme;

function pick<T extends object>(base: T, input: Optional<T> | undefined): T {
  if (!input) return { ...base };
  const out = { ...base };
  for (const key of Object.keys(input) as (keyof T)[]) {
    const value = input[key];
    if (value !== undefined) out[key] = value as T[keyof T];
  }
  return out;
}

/**
 * Builds a complete theme: `input` deep-merged over `base` (default:
 * `defaultTheme`). `undefined` values are ignored.
 *
 * ```ts
 * const brand = createTheme({ colors: { primary: "#7c3aed" }, guide: { style: "dashed" } });
 * const brandDark = createTheme({ colors: { primary: "#a78bfa" } }, darkTheme);
 * ```
 */
export function createTheme(input?: FacialCheckThemeInput, base: FacialCheckTheme = defaultTheme): FacialCheckTheme {
  return {
    colors: pick(base.colors, input?.colors),
    radius: input?.radius ?? base.radius,
    font: input?.font ?? base.font,
    maxWidth: input?.maxWidth ?? base.maxWidth,
    guide: pick(base.guide, input?.guide),
  };
}

/** Dark theme. Text contrast is at least 4.5:1 on its background. */
export const darkTheme: FacialCheckTheme = Object.freeze(
  createTheme({
    colors: {
      primary: "#60a5fa",
      onPrimary: "#0b1220",
      success: "#4ade80",
      warning: "#fbbf24",
      error: "#f87171",
      text: "#f3f4f6",
      muted: "#9ca3af",
      background: "#0b1220",
      overlay: "rgba(0, 0, 0, 0.65)",
      onOverlay: "#ffffff",
      track: "#1f2937",
    },
  }),
) as FacialCheckTheme;

const DASH: Record<FaceGuideLineStyle, string> = { solid: "none", dashed: "12 8", dotted: "0.1 10" };

/**
 * CSS custom properties of a theme (`--fc-primary`, `--fc-guide-width`…),
 * ready to spread into a `style`. This is what the components apply on
 * their root when a theme is given.
 */
export function themeToCssVars(theme: FacialCheckTheme): Record<string, string> {
  const { colors, guide } = theme;
  return {
    "--fc-primary": colors.primary,
    "--fc-on-primary": colors.onPrimary,
    "--fc-success": colors.success,
    "--fc-warning": colors.warning,
    "--fc-error": colors.error,
    "--fc-text": colors.text,
    "--fc-muted": colors.muted,
    "--fc-background": colors.background,
    "--fc-overlay": colors.overlay,
    "--fc-on-overlay": colors.onOverlay,
    "--fc-track": colors.track,
    "--fc-radius": theme.radius,
    "--fc-font": theme.font,
    "--fc-max-width": theme.maxWidth,
    "--fc-guide-color": guide.color,
    "--fc-guide-width": String(guide.width),
    "--fc-guide-dash": DASH[guide.style] ?? "none",
  };
}

/** `themeToCssVars` typed as a style object. */
export function themeStyle(theme: FacialCheckTheme): CSSProperties {
  return themeToCssVars(theme) as CSSProperties;
}

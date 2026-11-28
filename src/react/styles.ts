import type { CSSProperties } from "react";

import { defaultTheme as d } from "./theme";

/**
 * Default look of the components. Every color / size reads a CSS variable,
 * so the theme can be changed from CSS (or with the `theme` prop, which sets
 * these variables on the root element):
 *
 * ```css
 * .my-liveness { --fc-primary: #7c3aed; --fc-radius: 8px; }
 * ```
 *
 * | Variable | Default |
 * | --- | --- |
 * | `--fc-primary` | `#2563eb` |
 * | `--fc-on-primary` | `#ffffff` |
 * | `--fc-success` | `#16a34a` |
 * | `--fc-warning` | `#d97706` |
 * | `--fc-error` | `#dc2626` |
 * | `--fc-text` | `#111827` |
 * | `--fc-muted` | `#6b7280` |
 * | `--fc-background` | `#ffffff` |
 * | `--fc-track` | `#e5e7eb` |
 * | `--fc-overlay` | `rgba(17, 24, 39, 0.55)` |
 * | `--fc-on-overlay` | `#ffffff` |
 * | `--fc-radius` | `16px` |
 * | `--fc-max-width` | `480px` |
 * | `--fc-font` | `system-ui, sans-serif` |
 * | `--fc-guide-color` | `rgba(255, 255, 255, 0.85)` |
 * | `--fc-guide-width` | `4` |
 * | `--fc-guide-dash` | `none` |
 */
export const cssVar = {
  primary: `var(--fc-primary, ${d.colors.primary})`,
  onPrimary: `var(--fc-on-primary, ${d.colors.onPrimary})`,
  success: `var(--fc-success, ${d.colors.success})`,
  warning: `var(--fc-warning, ${d.colors.warning})`,
  error: `var(--fc-error, ${d.colors.error})`,
  text: `var(--fc-text, ${d.colors.text})`,
  muted: `var(--fc-muted, ${d.colors.muted})`,
  background: `var(--fc-background, ${d.colors.background})`,
  track: `var(--fc-track, ${d.colors.track})`,
  overlay: `var(--fc-overlay, ${d.colors.overlay})`,
  onOverlay: `var(--fc-on-overlay, ${d.colors.onOverlay})`,
  radius: `var(--fc-radius, ${d.radius})`,
  maxWidth: `var(--fc-max-width, ${d.maxWidth})`,
  font: `var(--fc-font, ${d.font})`,
  guideColor: `var(--fc-guide-color, ${d.guide.color})`,
  guideWidth: `var(--fc-guide-width, ${d.guide.width})`,
  guideDash: "var(--fc-guide-dash, none)",
} as const;

/** Joins class names, skipping empty values. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}

/** Default style merged with the user style (`unstyled` drops the default). */
export function sx(base: CSSProperties, style: CSSProperties | undefined, unstyled: boolean | undefined): CSSProperties | undefined {
  if (unstyled) return style;
  return style ? { ...base, ...style } : base;
}

export const buttonStyle: CSSProperties = {
  appearance: "none",
  border: "none",
  borderRadius: "999px",
  background: cssVar.primary,
  color: cssVar.onPrimary,
  font: "inherit",
  fontWeight: 600,
  fontSize: "1rem",
  padding: "0.75rem 1.5rem",
  minHeight: "44px",
  width: "100%",
  maxWidth: "320px",
  cursor: "pointer",
};

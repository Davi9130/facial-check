import { useId, type CSSProperties } from "react";
import { useThemeVars } from "./FacialCheckProvider";
import { cx, cssVar, sx } from "./styles";
import type { FacialCheckTheme, FacialCheckThemeInput } from "./theme";

/** Visual state of the face frame. */
export type FaceGuideState = "idle" | "searching" | "adjust" | "ready" | "success" | "error";

export interface FaceGuideProps {
  /** Default: `"idle"`. */
  state?: FaceGuideState | undefined;
  /** Progress of the current challenge (0 to 1), drawn around the frame. */
  progress?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  unstyled?: boolean | undefined;
  /**
   * How the 3:4 frame fits the area. `"cover"` (default) fills it and may
   * crop the edges, like the camera preview; `"contain"` keeps the whole oval
   * visible (used by the fullscreen layout) and dims the rest of the area.
   */
  fit?: "cover" | "contain" | undefined;
  /** Theme for this guide (merged over the provider theme). */
  theme?: FacialCheckTheme | FacialCheckThemeInput | undefined;
}

const COLORS: Record<FaceGuideState, string> = {
  idle: cssVar.guideColor,
  searching: cssVar.guideColor,
  adjust: cssVar.warning,
  ready: cssVar.primary,
  success: cssVar.success,
  error: cssVar.error,
};

const overlayStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  pointerEvents: "none",
};

// Oval in a 300×400 viewBox (same 3:4 ratio as the camera).
const CX = 150;
const CY = 190;
const RX = 105;
const RY = 140;
// Ramanujan approximation of the ellipse perimeter.
const PERIMETER = Math.PI * (3 * (RX + RY) - Math.sqrt((3 * RX + RY) * (RX + 3 * RY)));

// Same oval as a path starting at the top, so the progress grows clockwise from there.
const OVAL_FROM_TOP = `M ${CX} ${CY - RY} A ${RX} ${RY} 0 1 1 ${CX} ${CY + RY} A ${RX} ${RY} 0 1 1 ${CX} ${CY - RY}`;

// The dimmed area goes well beyond the 300×400 box, so it still covers the
// whole area when the frame is letterboxed (`fit="contain"`).
const DIM_AREA = { x: -3000, y: -3000, width: 6300, height: 6400 } as const;

/** Oval face frame drawn over the camera, colored by `state`. */
export function FaceGuide({ state = "idle", progress, className, style, unstyled, fit = "cover", theme }: FaceGuideProps) {
  const { vars } = useThemeVars(theme);
  const maskId = `fc-guide-mask-${useId().replace(/:/g, "")}`;
  const color = COLORS[state];
  const value = progress === undefined ? null : Math.min(1, Math.max(0, progress));
  return (
    <svg
      className={cx("fc-guide", className)}
      style={sx({ ...overlayStyle, ...(fit === "contain" ? { overflow: "visible" } : null), ...vars }, style, unstyled)}
      viewBox="0 0 300 400"
      preserveAspectRatio={fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"}
      aria-hidden="true"
      data-state={state}
    >
      <defs>
        <mask id={maskId}>
          <rect {...DIM_AREA} fill="white" />
          <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="black" />
        </mask>
      </defs>
      <rect {...DIM_AREA} fill={cssVar.overlay} mask={`url(#${maskId})`} />
      <ellipse
        className="fc-guide__frame"
        cx={CX}
        cy={CY}
        rx={RX}
        ry={RY}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        style={{
          strokeWidth: state === "searching" ? `calc(${cssVar.guideWidth} * 0.75)` : cssVar.guideWidth,
          strokeDasharray: state === "searching" ? "10 8" : cssVar.guideDash,
        }}
      />
      {value !== null && value > 0 && (
        <path
          className="fc-guide__progress"
          d={OVAL_FROM_TOP}
          fill="none"
          stroke={cssVar.success}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={`${PERIMETER * value} ${PERIMETER}`}
          data-progress={value}
        />
      )}
    </svg>
  );
}

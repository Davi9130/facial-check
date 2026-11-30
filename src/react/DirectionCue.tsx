import type { CSSProperties } from "react";
import type { ChallengeHint, ChallengeType } from "../types/challenge.types";
import { useThemeVars } from "./FacialCheckProvider";
import { cssVar, cx, sx } from "./styles";
import type { FacialCheckTheme, FacialCheckThemeInput } from "./theme";

/** Side of the screen a cue points to. */
export type ScreenSide = "left" | "right";

/**
 * Side of the screen the face moves to when the user performs `challenge`, or
 * `null` when it is not a head turn.
 *
 * Directions are the user's own: turning to their left moves the face to the
 * screen's left on a mirrored (selfie) preview, and to the right on an
 * unmirrored one.
 */
export function getTurnScreenSide(challenge: ChallengeType | null | undefined, mirrored = true): ScreenSide | null {
  if (challenge !== "turn-left" && challenge !== "turn-right") return null;
  return (challenge === "turn-left") === mirrored ? "left" : "right";
}

export interface DirectionCueProps {
  /** Challenge being performed; the cue only shows for `turn-left` / `turn-right`. */
  challenge: ChallengeType | null | undefined;
  /** Whether the preview is mirrored, as in `FaceCamera`. Default: `true`. */
  mirrored?: boolean | undefined;
  /** Live hint: `wrong-direction` makes the cue pulse in the warning color. */
  hint?: ChallengeHint | null | undefined;
  /** Progress of the challenge (0 to 1): the cue fades out as it completes. */
  progress?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  unstyled?: boolean | undefined;
  theme?: FacialCheckTheme | FacialCheckThemeInput | undefined;
}

const KEYFRAMES = `@keyframes fc-cue-left{0%,100%{transform:translateX(0);opacity:.35}50%{transform:translateX(-10px);opacity:1}}
@keyframes fc-cue-right{0%,100%{transform:translateX(0);opacity:.35}50%{transform:translateX(10px);opacity:1}}
@media (prefers-reduced-motion: reduce){.fc-direction-cue__chevron{animation:none!important;opacity:1!important}}`;

/**
 * Animated chevrons at the side of the face frame, showing where to turn the
 * head. Place it over the camera (it fills its positioned parent).
 */
export function DirectionCue({ challenge, mirrored = true, hint, progress = 0, className, style, unstyled, theme }: DirectionCueProps) {
  const { vars } = useThemeVars(theme);
  const side = getTurnScreenSide(challenge, mirrored);
  if (side === null) return null;
  const wrong = hint === "wrong-direction";
  const color = wrong ? cssVar.warning : cssVar.primary;
  const base: CSSProperties = {
    position: "absolute",
    top: "50%",
    [side]: "4%",
    transform: "translateY(-50%)",
    display: "flex",
    flexDirection: side === "left" ? "row" : "row-reverse",
    gap: "2px",
    pointerEvents: "none",
    color,
    opacity: Math.max(0.25, 1 - Math.min(1, Math.max(0, progress)) * 0.75),
    transition: "opacity 150ms linear, color 150ms linear",
    filter: "drop-shadow(0 1px 2px rgba(0,0,0,.45))",
    ...vars,
  };
  return (
    <div className={cx("fc-direction-cue", className)} style={sx(base, style, unstyled)} aria-hidden="true" data-side={side} data-hint={hint ?? undefined}>
      {!unstyled && <style>{KEYFRAMES}</style>}
      {[0, 1, 2].map((i) => (
        <svg
          key={i}
          className="fc-direction-cue__chevron"
          width="28"
          height="44"
          viewBox="0 0 28 44"
          style={unstyled ? undefined : { animation: `fc-cue-${side} ${wrong ? 600 : 1100}ms ease-in-out ${i * 140}ms infinite` }}
        >
          <path
            d={side === "left" ? "M20 6 L6 22 L20 38" : "M8 6 L22 22 L8 38"}
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </div>
  );
}

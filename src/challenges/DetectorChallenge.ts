import type { ChallengeEvidence, ChallengeHint, ChallengeStep, ChallengeType, Challenge } from "../types/challenge.types";
import type { DetectorInput, DetectorResult, HeadMovement, HeadPoseDetectorResult, MovementEvent } from "../types/detector.types";
import { headMovementAxis, type HeadPoseDetector } from "../detectors/HeadPoseDetector";

/** The head must be away from the neutral pose (or moving) this long before `look-straight` shows. */
const LOOK_STRAIGHT_AFTER_MS = 500;
/** Turned at least this far (degrees) the other way, for `WRONG_DIRECTION_AFTER_MS`, gives `wrong-direction`. */
const WRONG_DIRECTION_DEG = 12;
const WRONG_DIRECTION_AFTER_MS = 250;
/** Progress from which `keep-turning` shows (the movement started the right way). */
const KEEP_TURNING_FROM = 0.2;

interface ScalarDetector {
  update(input: DetectorInput, timestamp?: number): DetectorResult;
  reset(): void;
}

function evidence(event: MovementEvent, direction?: string): ChallengeEvidence {
  return {
    detector: event.type,
    ...(direction === undefined ? {} : { direction }),
    confidence: event.confidence,
    durationMs: event.durationMs,
    frames: event.frames,
    timestamp: event.timestamp,
  };
}

/** Hints of a single-signal challenge: `more` while the movement is too small, `relax` while it cannot start. */
export interface ScalarHints {
  readonly more: ChallengeHint;
  readonly relax: ChallengeHint;
}

/** The face must stay non-neutral this long before `relax-face` shows. */
const RELAX_AFTER_MS = 600;
/** The movement must stay started-but-too-small this long before `open-wider` / `smile-bigger` shows. */
const MORE_AFTER_MS = 300;

/** Challenge completed by the first event of a single-signal detector (blink, mouth, smile). */
export abstract class ScalarDetectorChallenge implements Challenge {
  abstract readonly type: ChallengeType;
  private notArmedSince: number | null = null;
  private moreSince: number | null = null;

  protected constructor(
    private readonly detector: ScalarDetector,
    private readonly hints: ScalarHints | null = null,
  ) {}

  update(input: DetectorInput, timestamp: number): ChallengeStep {
    const r = this.detector.update(input, timestamp);
    return {
      progress: r.event ? 1 : r.progress,
      completed: r.event !== null,
      hasFace: r.hasData,
      evidence: r.event ? evidence(r.event) : null,
      hint: r.event ? this.clearHint() : this.hint(r, timestamp),
    };
  }

  reset(): void {
    this.detector.reset();
    this.clearHint();
  }

  private hint(r: DetectorResult, ts: number): ChallengeHint | null {
    if (!this.hints || !r.hasData) return this.clearHint();
    if (r.phase === "idle" || r.phase === "cooldown") {
      this.moreSince = null;
      this.notArmedSince ??= ts;
      return ts - this.notArmedSince >= RELAX_AFTER_MS ? this.hints.relax : null;
    }
    this.notArmedSince = null;
    if (r.progress >= KEEP_TURNING_FROM) {
      this.moreSince ??= ts;
      return ts - this.moreSince >= MORE_AFTER_MS ? this.hints.more : null;
    }
    this.moreSince = null;
    return null;
  }

  private clearHint(): null {
    this.notArmedSince = null;
    this.moreSince = null;
    return null;
  }
}

/**
 * Challenge completed by a head movement in one of `directions`. Also reports
 * a `hint` (look straight first, keep turning, wrong direction) so the UI can
 * guide the user while they move.
 */
export abstract class HeadMovementChallenge implements Challenge {
  abstract readonly type: ChallengeType;
  private notArmedSince: number | null = null;
  private wrongSince: number | null = null;

  protected constructor(
    private readonly detector: HeadPoseDetector,
    private readonly directions: readonly HeadMovement[],
  ) {}

  update(input: DetectorInput, timestamp: number): ChallengeStep {
    const r: HeadPoseDetectorResult = this.detector.update(input, timestamp);
    const event = r.events.find((e) => this.directions.includes(e.direction)) ?? null;
    const progress = r.activeMovement && this.directions.includes(r.activeMovement) ? r.progress : 0;
    return {
      progress: event ? 1 : progress,
      completed: event !== null,
      hasFace: r.hasData,
      evidence: event ? evidence(event, event.direction) : null,
      hint: event ? this.clearHint() : this.hint(r, progress, timestamp),
    };
  }

  reset(): void {
    this.detector.reset();
    this.clearHint();
  }

  private hint(r: HeadPoseDetectorResult, progress: number, ts: number): ChallengeHint | null {
    const relative = r.relative;
    if (!r.hasData || !relative) return this.clearHint();

    const wrongWay = this.directions.every((d) => {
      const { axis, sign } = headMovementAxis(d);
      return sign * relative[axis] <= -WRONG_DIRECTION_DEG;
    });
    if (wrongWay) {
      this.wrongSince ??= ts;
      if (ts - this.wrongSince >= WRONG_DIRECTION_AFTER_MS) return "wrong-direction";
    } else {
      this.wrongSince = null;
    }

    const armed = this.directions.some((d) => r.phases[d] === "ready" || r.phases[d] === "active");
    if (!armed) {
      this.notArmedSince ??= ts;
      return ts - this.notArmedSince >= LOOK_STRAIGHT_AFTER_MS ? "look-straight" : null;
    }
    this.notArmedSince = null;
    return progress >= KEEP_TURNING_FROM ? "keep-turning" : null;
  }

  private clearHint(): null {
    this.notArmedSince = null;
    this.wrongSince = null;
    return null;
  }
}

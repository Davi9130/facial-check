import { HeadPoseAnalyzer } from "../analysis/HeadPoseAnalyzer";
import type { HeadPoseAnalysis } from "../types/analysis.types";
import type {
  DetectorInput,
  DetectorPhase,
  HeadMovement,
  HeadPoseBaseline,
  HeadMovementEvent,
  HeadPoseDetectorOptions,
  HeadPoseDetectorResult,
  HeadPoseThresholds,
  SmoothedHeadPose,
} from "../types/detector.types";
import {
  frameTimestamp,
  HOLD_TEMPORAL_DEFAULTS,
  isFaceAnalysis,
  resolveTemporalOptions, toMovementEvent, type ResolvedTemporalOptions } from "./MovementDetector";
import { ExponentialMovingAverage } from "./smoothing";
import { TemporalTrigger } from "./TemporalTrigger";

type Axis = "yaw" | "pitch" | "roll";

/** Axis and sign of each movement, following the `HeadPose` conventions (subject's own sides). */
const MOVEMENTS: Readonly<Record<HeadMovement, { readonly axis: Axis; readonly sign: 1 | -1 }>> = {
  "turn-right": { axis: "yaw", sign: 1 },
  "turn-left": { axis: "yaw", sign: -1 },
  "look-up": { axis: "pitch", sign: 1 },
  "look-down": { axis: "pitch", sign: -1 },
  "tilt-right": { axis: "roll", sign: 1 },
  "tilt-left": { axis: "roll", sign: -1 },
};

export const HEAD_MOVEMENTS: readonly HeadMovement[] = Object.keys(MOVEMENTS) as HeadMovement[];

/** Pose axis and sign of a head movement (`turn-left` → yaw, -1). */
export function headMovementAxis(movement: HeadMovement): { readonly axis: Axis; readonly sign: 1 | -1 } {
  return MOVEMENTS[movement];
}

const AXES: readonly Axis[] = ["yaw", "pitch", "roll"];

const DEFAULT_THRESHOLDS: Readonly<Record<Axis, Required<HeadPoseThresholds>>> = {
  yaw: { enter: 16, exit: 8 },
  pitch: { enter: 15, exit: 8 },
  roll: { enter: 15, exit: 8 },
};

const DEFAULT_MAX_BASELINE_OFFSET = 12;
/** The head is still when its smoothed angle moved less than this (degrees) over `STILL_WINDOW_MS`. */
const STILL_RANGE_DEG = 8;
const STILL_WINDOW_MS = 150;
/** At least this much of the window must be covered by frames to judge stillness. */
const STILL_MIN_SPAN_MS = 60;
/** Time constant of the adaptive baseline near the neutral pose, in ms. */
const BASELINE_TAU_MS = 800;
/** Time constant when the head settled away from the baseline with nothing armed (e.g. back from a turn), in ms. */
const BASELINE_SETTLE_TAU_MS = 150;

/** Neutral pose of one axis and the recent angles used to tell whether the head is still. */
class AxisBaseline {
  value: number | null = null;
  private window: { ts: number; angle: number }[] = [];

  constructor(private readonly maxOffset: number) {}

  /** Records `angle` and returns whether the head is still on this axis. */
  push(angle: number, ts: number): boolean {
    this.window.push({ ts, angle });
    while (this.window.length > 1 && ts - (this.window[0] as { ts: number }).ts > STILL_WINDOW_MS) this.window.shift();
    if (this.value === null) this.value = this.clamp(angle);
    const first = this.window[0] as { ts: number };
    if (ts - first.ts < STILL_MIN_SPAN_MS) return false;
    let min = Infinity;
    let max = -Infinity;
    for (const s of this.window) {
      if (s.angle < min) min = s.angle;
      if (s.angle > max) max = s.angle;
    }
    return max - min < STILL_RANGE_DEG;
  }

  /** Moves the baseline towards `angle` (bounded), for a frame `dt` ms long. */
  adapt(angle: number, dt: number, tauMs: number): void {
    if (this.value === null || dt <= 0) return;
    const k = 1 - Math.exp(-dt / tauMs);
    this.value = this.clamp(this.value + k * (angle - this.value));
  }

  /** Forgets the stillness window (frames stopped); the baseline itself is kept. */
  interrupt(): void {
    this.window = [];
  }

  reset(): void {
    this.value = null;
    this.window = [];
  }

  private clamp(angle: number): number {
    // `+ 0` turns -0 into 0.
    return Math.max(-this.maxOffset, Math.min(this.maxOffset, angle)) + 0;
  }
}

/**
 * Detects head movements (turn left/right, look up/down, tilt left/right) from
 * the smoothed head pose.
 *
 * Angles are measured from a neutral pose (`baseline`). With the default
 * `"adaptive"` baseline, the neutral pose is the one the user holds while
 * still (bounded by `maxBaselineOffset`), so a camera off to the side does
 * not make one direction impossible and the other one free.
 *
 * Each movement must start from rest on its axis (head still, |angle| below
 * `exit` for `minRestFrames`), go past `enter` and stay there for
 * `minActiveMs` (and `minActiveFrames`). Passing through the rest zone while
 * moving (e.g. coming back from a turn to the other side) does not arm a
 * movement. The head must come back to rest before the same movement counts
 * again.
 * Directions are the subject's own (`turn-left` = the subject turns to their left).
 */
export class HeadPoseDetector {
  private readonly temporal: ResolvedTemporalOptions;
  private readonly movements: readonly HeadMovement[];
  private readonly smoothers: Record<Axis, ExponentialMovingAverage>;
  private readonly triggers = new Map<HeadMovement, TemporalTrigger>();
  private readonly headPoseAnalyzer: HeadPoseAnalyzer;
  private readonly adaptive: boolean;
  private readonly baselines: Record<Axis, AxisBaseline>;
  private readonly axisMovements: Record<Axis, HeadMovement[]> = { yaw: [], pitch: [], roll: [] };
  private eventCounts: Partial<Record<HeadMovement, number>> = {};
  private lastTimestamp: number | null = null;

  constructor(options: HeadPoseDetectorOptions = {}) {
    this.temporal = resolveTemporalOptions(options, HOLD_TEMPORAL_DEFAULTS);
    this.movements = [...new Set(options.movements ?? HEAD_MOVEMENTS)];
    for (const m of this.movements) {
      if (!(m in MOVEMENTS)) throw new RangeError(`HeadPoseDetector: unknown movement "${String(m)}".`);
    }
    const thresholds: Record<Axis, Required<HeadPoseThresholds>> = {
      yaw: { ...DEFAULT_THRESHOLDS.yaw, ...options.yaw },
      pitch: { ...DEFAULT_THRESHOLDS.pitch, ...options.pitch },
      roll: { ...DEFAULT_THRESHOLDS.roll, ...options.roll },
    };
    for (const m of this.movements) {
      const th = thresholds[MOVEMENTS[m].axis];
      if (!(th.enter > 0 && th.exit >= 0 && th.exit <= th.enter)) {
        throw new RangeError(`HeadPoseDetector: invalid thresholds for ${MOVEMENTS[m].axis}.`);
      }
      this.triggers.set(
        m,
        new TemporalTrigger({
          mode: "hold",
          enter: th.enter,
          exit: th.exit,
          minActiveFrames: this.temporal.minActiveFrames,
          minActiveMs: this.temporal.minActiveMs,
          minRestFrames: this.temporal.minRestFrames,
          minConfidence: this.temporal.minConfidence,
          maxActiveMs: Infinity,
        }),
      );
    }
    const alpha = this.temporal.smoothing;
    this.smoothers = {
      yaw: new ExponentialMovingAverage(alpha),
      pitch: new ExponentialMovingAverage(alpha),
      roll: new ExponentialMovingAverage(alpha),
    };
    this.headPoseAnalyzer = new HeadPoseAnalyzer(options.headPose);

    const baseline: HeadPoseBaseline = options.baseline ?? "adaptive";
    if (baseline !== "adaptive" && baseline !== "absolute") {
      throw new RangeError(`HeadPoseDetector: unknown baseline "${String(baseline)}".`);
    }
    this.adaptive = baseline === "adaptive";
    const maxOffset = options.maxBaselineOffset ?? DEFAULT_MAX_BASELINE_OFFSET;
    if (!(Number.isFinite(maxOffset) && maxOffset >= 0)) {
      throw new RangeError("HeadPoseDetector: maxBaselineOffset must be a number >= 0.");
    }
    this.baselines = {
      yaw: new AxisBaseline(this.adaptive ? maxOffset : 0),
      pitch: new AxisBaseline(this.adaptive ? maxOffset : 0),
      roll: new AxisBaseline(this.adaptive ? maxOffset : 0),
    };
    for (const m of this.movements) this.axisMovements[MOVEMENTS[m].axis].push(m);
    this.exits = { yaw: thresholds.yaw.exit, pitch: thresholds.pitch.exit, roll: thresholds.roll.exit };
  }

  private readonly exits: Record<Axis, number>;

  /** Events confirmed per movement since creation or the last `reset()`. */
  get counts(): Readonly<Partial<Record<HeadMovement, number>>> {
    return { ...this.eventCounts };
  }

  /** Feeds one frame. Call once per frame, in order. */
  update(input: DetectorInput, timestamp?: number): HeadPoseDetectorResult {
    const ts = frameTimestamp(input, timestamp);
    const gap = this.lastTimestamp === null ? 0 : ts - this.lastTimestamp;
    this.lastTimestamp = ts;
    if (gap > this.temporal.maxFrameGapMs || gap < 0) this.disarm();

    const analysis: HeadPoseAnalysis | null = input
      ? isFaceAnalysis(input)
        ? input.headPose
        : this.headPoseAnalyzer.analyze(input)
      : null;
    if (!analysis || ![analysis.yaw, analysis.pitch, analysis.roll].every(Number.isFinite)) {
      this.disarm();
      return this.result(ts, null, null, null, false, {}, null, 0, []);
    }

    const raw: SmoothedHeadPose = { yaw: analysis.yaw, pitch: analysis.pitch, roll: analysis.roll };
    const pose: SmoothedHeadPose = {
      yaw: this.smoothers.yaw.push(raw.yaw),
      pitch: this.smoothers.pitch.push(raw.pitch),
      roll: this.smoothers.roll.push(raw.roll),
    };

    const relative: Record<Axis, number> = { yaw: 0, pitch: 0, roll: 0 };
    const stillAxes: Record<Axis, boolean> = { yaw: false, pitch: false, roll: false };
    for (const axis of AXES) {
      const b = this.baselines[axis];
      stillAxes[axis] = b.push(pose[axis], ts);
      const tau = this.adaptive && stillAxes[axis] ? this.adaptTau(axis, pose[axis] - (b.value ?? 0)) : null;
      if (tau !== null) b.adapt(pose[axis], gap, tau);
      relative[axis] = pose[axis] - (b.value ?? 0);
    }

    const phases: Partial<Record<HeadMovement, DetectorPhase>> = {};
    const events: HeadMovementEvent[] = [];
    let activeMovement: HeadMovement | null = null;
    let progress = 0;
    for (const m of this.movements) {
      const { axis, sign } = MOVEMENTS[m];
      const trigger = this.triggers.get(m);
      if (!trigger) continue;
      const angle = relative[axis];
      // Rest only counts while the head is still: moving through the rest zone does not arm.
      const step = trigger.update(sign * angle, ts, stillAxes[axis] ? Math.abs(angle) : Infinity);
      phases[m] = step.phase;
      if (step.fired) {
        events.push({ ...toMovementEvent(step.fired, sign), type: "head-movement", direction: m });
        this.eventCounts[m] = (this.eventCounts[m] ?? 0) + 1;
      }
      // Armed movements report progress as the head moves towards the threshold.
      if (step.fired) {
        progress = Math.max(progress, step.progress);
      } else if ((step.phase === "active" || step.phase === "ready") && step.progress > 0 && step.progress >= progress) {
        progress = step.progress;
        activeMovement = m;
      }
    }

    const baseline: SmoothedHeadPose = {
      yaw: this.baselines.yaw.value ?? 0,
      pitch: this.baselines.pitch.value ?? 0,
      roll: this.baselines.roll.value ?? 0,
    };
    const still = AXES.every((axis) => this.axisMovements[axis].length === 0 || stillAxes[axis]);
    return this.result(ts, raw, pose, { baseline, relative }, still, phases, activeMovement, progress, events);
  }

  /**
   * Time constant for the baseline to follow the still head: slow near the
   * neutral pose, fast while no movement of the axis is armed (the user
   * settled somewhere new, e.g. after a turn), `null` (frozen) when the head
   * stopped mid-movement.
   */
  private adaptTau(axis: Axis, offset: number): number | null {
    if (Math.abs(offset) < this.exits[axis]) return BASELINE_TAU_MS;
    const nothingArmed = this.axisMovements[axis].every((m) => {
      const phase = this.triggers.get(m)?.getPhase();
      return phase === "idle" || phase === undefined;
    });
    return nothingArmed ? BASELINE_SETTLE_TAU_MS : null;
  }

  /** Clears all state, including the event counts. */
  reset(): void {
    this.disarm();
    for (const b of Object.values(this.baselines)) b.reset();
    this.lastTimestamp = null;
    this.eventCounts = {};
  }

  private disarm(): void {
    for (const s of Object.values(this.smoothers)) s.reset();
    for (const t of this.triggers.values()) t.disarm();
    for (const b of Object.values(this.baselines)) b.interrupt();
  }

  private result(
    timestamp: number,
    raw: SmoothedHeadPose | null,
    pose: SmoothedHeadPose | null,
    reference: { baseline: SmoothedHeadPose; relative: SmoothedHeadPose } | null,
    still: boolean,
    phases: Partial<Record<HeadMovement, DetectorPhase>>,
    activeMovement: HeadMovement | null,
    progress: number,
    events: HeadMovementEvent[],
  ): HeadPoseDetectorResult {
    if (!pose) for (const m of this.movements) phases[m] = "idle";
    let count = 0;
    for (const n of Object.values(this.eventCounts)) count += n ?? 0;
    return {
      timestamp,
      hasData: pose !== null,
      raw,
      pose,
      baseline: reference?.baseline ?? null,
      relative: reference?.relative ?? null,
      still,
      phases,
      activeMovement,
      progress,
      event: events[0] ?? null,
      events,
      count,
      counts: this.counts,
    };
  }
}

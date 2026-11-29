import { EyeAnalyzer } from "../analysis/EyeAnalyzer";
import type { EyeAnalysis, FaceAnalysis } from "../types/analysis.types";
import type { FaceDetectionResult } from "../types/face.types";
import type {
  BlinkDetectorOptions,
  BlinkDetectorResult,
  BlinkEvent,
  BlinkMetric,
  DetectorInput,
  MovementEvent,
} from "../types/detector.types";
import {
  isFaceAnalysis,
  resolveTemporalOptions,
  ScalarMovementDetector,
  type MetricThresholds,
  type SignalSample,
} from "./MovementDetector";

/** Lowest open-eye level used to compute ratios, so a face seen with the eyes shut never divides by ~0. */
const MIN_BASELINE: Readonly<Record<BlinkMetric, number>> = { ear: 0.1, openness: 0.2 };
/** Per-frame update of the open-eye level: fast when the eyes open wider, slow when they narrow. */
const BASELINE_RISE = 0.3;
const BASELINE_FALL = 0.05;

/**
 * Detects blinks: eyes open → closed → open again within `maxClosedMs`.
 *
 * Uses the Eye Aspect Ratio (mean of both eyes) when the eyes were analyzed
 * from landmarks, or the eye openness when they came from blink blendshapes.
 * A blink lasts 100–300 ms, so by default nothing is smoothed and a single
 * closed frame between two open frames is enough: at 10 fps a blink may be
 * seen in one frame only.
 *
 * Thresholds are relative to the user's own open-eye level by default
 * (`thresholdMode: "relative"`): the detector follows the open-eye value
 * while the eyes are not closed, and the eyes count as closed at
 * `closedRatio` of it. Noise or jitter with the eyes open stays far above
 * that, so it never counts as a blink.
 *
 * ```ts
 * const blink = new BlinkDetector();
 * const { event } = blink.update(analyzer.analyze(faces, now));
 * if (event) console.info("blink", event.confidence);
 * ```
 */
export class BlinkDetector extends ScalarMovementDetector<BlinkMetric, BlinkEvent> {
  private readonly relativeMode: boolean;
  private readonly ratio: MetricThresholds;
  private readonly ear: MetricThresholds;
  private readonly openness: MetricThresholds;
  private readonly eyeAnalyzer: EyeAnalyzer;
  /** Open-eye level of `baselineMetric` (relative mode). */
  private baseline: number | null = null;
  private baselineMetric: BlinkMetric | null = null;

  constructor(options: BlinkDetectorOptions = {}) {
    super(
      "cycle",
      resolveTemporalOptions(options, {
        smoothing: 1,
        minActiveFrames: 1,
        minActiveMs: 0,
        minRestFrames: 1,
        minConfidence: 0.25,
        maxFrameGapMs: 500,
      }),
      options.maxClosedMs ?? 700,
    );
    const mode = options.thresholdMode ?? "relative";
    if (mode !== "relative" && mode !== "absolute") {
      throw new RangeError(`BlinkDetector: unknown thresholdMode "${String(mode)}".`);
    }
    this.relativeMode = mode === "relative";
    this.ratio = { enter: options.closedRatio ?? 0.6, exit: options.openRatio ?? 0.8, decreasing: true };
    if (!(this.ratio.enter > 0 && this.ratio.enter <= this.ratio.exit && this.ratio.exit <= 1)) {
      throw new RangeError("BlinkDetector: closedRatio and openRatio must satisfy 0 < closedRatio <= openRatio <= 1.");
    }
    this.ear = { enter: options.closedEar ?? 0.2, exit: options.openEar ?? 0.25, decreasing: true };
    this.openness = { enter: options.closedOpenness ?? 0.45, exit: options.openOpenness ?? 0.6, decreasing: true };
    if (this.ear.exit < this.ear.enter || this.openness.exit < this.openness.enter) {
      throw new RangeError("BlinkDetector: open thresholds must not be below closed thresholds.");
    }
    this.eyeAnalyzer = new EyeAnalyzer(options.eyes);
  }

  /** Learned open-eye level (EAR or openness, relative mode), or `null` before the first frame. */
  get openEyeLevel(): number | null {
    return this.baseline;
  }

  /** Feeds one frame. Call once per frame, in order. */
  update(input: DetectorInput, timestamp?: number): BlinkDetectorResult {
    return this.process(input, timestamp);
  }

  /** Clears all state, including the event count and the learned open-eye level. */
  override reset(): void {
    super.reset();
    this.baseline = null;
    this.baselineMetric = null;
  }

  protected sample(input: FaceAnalysis | FaceDetectionResult): SignalSample<BlinkMetric> | null {
    const eyes: EyeAnalysis | null = isFaceAnalysis(input) ? input.eyes : this.eyeAnalyzer.analyze(input);
    if (!eyes) return null;
    const metric: BlinkMetric = eyes.source === "landmarks" && eyes.averageEar !== null ? "ear" : "openness";
    if (metric !== this.baselineMetric) {
      this.baseline = null;
      this.baselineMetric = metric;
    }
    return { metric, value: metric === "ear" ? (eyes.averageEar as number) : eyes.openness };
  }

  protected thresholds(metric: BlinkMetric): MetricThresholds {
    if (this.relativeMode) return this.ratio;
    return metric === "ear" ? this.ear : this.openness;
  }

  /** Relative mode: the value as a fraction of the open-eye level, then updates that level. */
  protected override signal(value: number): number {
    if (!this.relativeMode) return value;
    const metric = this.baselineMetric ?? "openness";
    const level = this.baseline;
    if (level === null) {
      this.baseline = value;
      return 1;
    }
    const ratio = value / Math.max(level, MIN_BASELINE[metric]);
    if (value >= level) this.baseline = level + BASELINE_RISE * (value - level);
    else if (ratio > this.ratio.enter) this.baseline = level + BASELINE_FALL * (value - level);
    return ratio;
  }

  protected buildEvent(base: MovementEvent, metric: BlinkMetric): BlinkEvent {
    // Relative mode: the trigger peak is a ratio; report it in the metric's own unit.
    const peak = this.relativeMode ? base.peak * Math.max(this.baseline ?? 0, MIN_BASELINE[metric]) : base.peak;
    return { ...base, peak, type: "blink", metric };
  }
}

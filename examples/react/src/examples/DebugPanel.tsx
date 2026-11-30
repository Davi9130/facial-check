import { useEffect, useRef, useState } from "react";
import type { ChallengeProgress, FaceAnalysis } from "facial-check";
import { HeadPoseDetector } from "facial-check/detectors";

/** Same yaw thresholds as the SDK's HeadPoseDetector defaults. */
const ENTER = 16;
const EXIT = 8;
const RANGE = 40;

interface Snapshot {
  fps: number;
  analysis: FaceAnalysis | null;
  baseline: number | null;
  relative: number | null;
  still: boolean;
  progress: ChallengeProgress | null;
}

/**
 * Live debug data of a `FaceLiveness` session, for calibrating thresholds on
 * real faces. Feed it with `onFrame` and `onProgress`; it re-renders 10 times
 * per second at most. The pose numbers come from a `HeadPoseDetector` of its
 * own, with the SDK defaults, so the baseline shown follows the same rules.
 */
export function useDebugFeed() {
  const detector = useRef(new HeadPoseDetector({ movements: ["turn-left", "turn-right"] }));
  const data = useRef<Snapshot>({ fps: 0, analysis: null, baseline: null, relative: null, still: false, progress: null });
  const times = useRef<number[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot>(data.current);

  useEffect(() => {
    const timer = setInterval(() => setSnapshot({ ...data.current }), 100);
    return () => clearInterval(timer);
  }, []);

  return {
    snapshot,
    onFrame(analysis: FaceAnalysis) {
      const t = times.current;
      t.push(analysis.timestamp);
      while (t.length > 1 && analysis.timestamp - (t[0] as number) > 1000) t.shift();
      const r = detector.current.update(analysis, analysis.timestamp);
      data.current = {
        ...data.current,
        fps: t.length > 1 ? ((t.length - 1) * 1000) / (analysis.timestamp - (t[0] as number)) : 0,
        analysis,
        baseline: r.baseline?.yaw ?? null,
        relative: r.relative?.yaw ?? null,
        still: r.still,
      };
    },
    onProgress(progress: ChallengeProgress) {
      data.current = { ...data.current, progress };
    },
    reset() {
      detector.current.reset();
      times.current = [];
      data.current = { fps: 0, analysis: null, baseline: null, relative: null, still: false, progress: null };
    },
  };
}

const fmt = (v: number | null | undefined, digits = 1, unit = "") => (v == null ? "—" : `${v.toFixed(digits)}${unit}`);

export function DebugPanel({ snapshot }: { snapshot: Snapshot }) {
  const { analysis: a, progress: p } = snapshot;
  const pose = a?.headPose;
  return (
    <div className="debug">
      <YawBar relative={snapshot.relative} />
      <dl>
        <dt>FPS</dt>
        <dd>{fmt(snapshot.fps, 0)}</dd>
        <dt>Yaw / pitch / roll</dt>
        <dd>
          {pose ? `${fmt(pose.yaw, 0, "°")} / ${fmt(pose.pitch, 0, "°")} / ${fmt(pose.roll, 0, "°")}` : "—"}
          {pose && <span className="muted"> ({pose.source})</span>}
        </dd>
        <dt>Frente aprendida</dt>
        <dd>{fmt(snapshot.baseline, 1, "°")}</dd>
        <dt>Yaw relativo</dt>
        <dd>
          {fmt(snapshot.relative, 1, "°")} {snapshot.still ? <span className="tag">parado</span> : <span className="tag tag--muted">em movimento</span>}
        </dd>
        <dt>Desafio</dt>
        <dd>
          {p?.current ?? "—"} {p && p.current && <span className="muted">({Math.round(p.challengeProgress * 100)}%)</span>}
        </dd>
        <dt>Dica</dt>
        <dd>{p?.hint ? <span className="tag">{p.hint}</span> : "—"}</dd>
        <dt>Boca / sorriso</dt>
        <dd>
          {fmt(a?.mouth?.openness, 2)} / {fmt(a?.mouth?.smileScore, 2)}
        </dd>
        <dt>Olhos</dt>
        <dd>{fmt(a?.eyes?.openness, 2)}</dd>
        <dt>Luz (rosto / fundo)</dt>
        <dd>
          {a?.lighting ? `${a.lighting.faceBrightness} / ${a.lighting.backgroundBrightness ?? "—"}` : "—"}
          {a?.lighting?.issue && <span className="tag tag--warn"> {a.lighting.issue}</span>}
        </dd>
        <dt>Issues</dt>
        <dd>{a && a.issues.length > 0 ? a.issues.join(", ") : "—"}</dd>
      </dl>
    </div>
  );
}

/** Relative yaw on a −40°…+40° bar, with the rest (±8°) and turn (±16°) thresholds. */
function YawBar({ relative }: { relative: number | null }) {
  const pos = (deg: number) => `${((Math.max(-RANGE, Math.min(RANGE, deg)) + RANGE) / (2 * RANGE)) * 100}%`;
  const turned = relative !== null && Math.abs(relative) >= ENTER;
  return (
    <div className="yawbar" aria-label="Yaw relativo">
      <div className="yawbar__rest" style={{ left: pos(-EXIT), right: `calc(100% - ${pos(EXIT)})` }} />
      <div className="yawbar__mark" style={{ left: pos(-ENTER) }} />
      <div className="yawbar__mark" style={{ left: pos(ENTER) }} />
      {relative !== null && <div className={`yawbar__dot${turned ? " yawbar__dot--on" : ""}`} style={{ left: pos(relative) }} />}
      <span className="yawbar__label yawbar__label--left">esquerda (sujeito) −</span>
      <span className="yawbar__label yawbar__label--right">+ direita</span>
    </div>
  );
}

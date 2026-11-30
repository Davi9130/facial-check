import { useEffect, useState } from "react";
import type { FacialCheckCaptures, FacialCheckResult } from "facial-check";

/** Summary of a `FacialCheckResult`, plus its captures when enabled. */
export function ResultView({ result }: { result: FacialCheckResult }) {
  return (
    <div className="result">
      <dl>
        <dt>Status</dt>
        <dd>{result.status}</dd>
        <dt>Desafios</dt>
        <dd>
          {result.challenges.passed ? "concluídos" : "não concluídos"}
          <span className="muted"> (presença, não antifraude)</span>
        </dd>
        <dt>PAD</dt>
        <dd>{result.pad ? result.pad.status : "não configurado"}</dd>
        <dt>Duração</dt>
        <dd>{result.durationMs != null ? `${(result.durationMs / 1000).toFixed(1)} s` : "—"}</dd>
      </dl>
      {result.captures && <CapturesView captures={result.captures} />}
      <details>
        <summary>JSON completo</summary>
        <pre>{JSON.stringify({ ...result, captures: summarize(result.captures) }, null, 2)}</pre>
      </details>
    </div>
  );
}

/** Pictures of each completed challenge and the GIF built from them. */
function CapturesView({ captures }: { captures: FacialCheckCaptures }) {
  const urls = useObjectUrls(captures);
  if (!urls) return null;
  return (
    <div className="captures">
      {urls.gif && (
        <figure>
          <img src={urls.gif} alt="GIF dos desafios" />
          <figcaption>
            GIF · <a href={urls.gif} download="facial-check.gif">baixar</a>
          </figcaption>
        </figure>
      )}
      <div className="capture-frames">
        {captures.frames.map((frame, i) => (
          <figure key={frame.index}>
            <img src={urls.frames[i]} alt={`Desafio ${frame.challenge}`} />
            <figcaption>{frame.challenge}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

/** Object URLs for the blobs, revoked when the captures change or the view unmounts. */
function useObjectUrls(captures: FacialCheckCaptures) {
  const [urls, setUrls] = useState<{ gif: string | null; frames: string[] } | null>(null);
  useEffect(() => {
    const next = {
      gif: captures.gif ? URL.createObjectURL(captures.gif) : null,
      frames: captures.frames.map((f) => URL.createObjectURL(f.image)),
    };
    setUrls(next);
    return () => {
      if (next.gif) URL.revokeObjectURL(next.gif);
      next.frames.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [captures]);
  return urls;
}

/** Blobs serialize to `{}`: show their type and size instead. */
function summarize(captures: FacialCheckCaptures | null) {
  if (!captures) return null;
  const blob = (b: Blob) => `${b.type}, ${(b.size / 1024).toFixed(1)} KB`;
  return {
    frames: captures.frames.map(({ image, ...rest }) => ({ ...rest, image: blob(image) })),
    gif: captures.gif ? blob(captures.gif) : null,
  };
}

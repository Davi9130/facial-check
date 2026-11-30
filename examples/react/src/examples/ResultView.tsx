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
      {urls.video && captures.video && (
        <figure>
          <video src={urls.video} controls playsInline muted />
          <figcaption>
            Vídeo · {(captures.video.durationMs / 1000).toFixed(1)} s · {captures.video.mimeType} ·{" "}
            <a href={urls.video} download={`facial-check.${captures.video.mimeType.includes("mp4") ? "mp4" : "webm"}`}>
              baixar
            </a>
          </figcaption>
        </figure>
      )}
      {urls.portrait && (
        <figure>
          <img src={urls.portrait} alt="Foto de frente" />
          <figcaption>Foto de frente{captures.portrait ? ` (yaw ${captures.portrait.yaw.toFixed(0)}°)` : ""}</figcaption>
        </figure>
      )}
      {urls.gif && (
        <figure>
          <img src={urls.gif} alt="GIF dos desafios" />
          <figcaption>
            GIF{captures.gif ? ` · ${(captures.gif.size / 1024).toFixed(0)} KB` : ""} · <a href={urls.gif} download="facial-check.gif">baixar</a>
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
  const [urls, setUrls] = useState<{ gif: string | null; portrait: string | null; video: string | null; frames: string[] } | null>(null);
  useEffect(() => {
    const next = {
      gif: captures.gif ? URL.createObjectURL(captures.gif) : null,
      portrait: captures.portrait ? URL.createObjectURL(captures.portrait.image) : null,
      video: captures.video ? URL.createObjectURL(captures.video.blob) : null,
      frames: captures.frames.map((f) => URL.createObjectURL(f.image)),
    };
    setUrls(next);
    return () => {
      if (next.gif) URL.revokeObjectURL(next.gif);
      if (next.portrait) URL.revokeObjectURL(next.portrait);
      if (next.video) URL.revokeObjectURL(next.video);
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
    portrait: captures.portrait ? { ...captures.portrait, image: blob(captures.portrait.image) } : null,
    gif: captures.gif ? blob(captures.gif) : null,
    video: captures.video ? { ...captures.video, blob: blob(captures.video.blob) } : null,
  };
}

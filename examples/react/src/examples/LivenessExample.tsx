import { useState } from "react";
import type { FacialCheckResult } from "facial-check";
import { FaceLiveness, type FaceLivenessLayout } from "facial-check/react";
import { ExampleLogo } from "../brand/ExampleLogo";
import type { ExampleProps } from "../App";
import { engineOptions } from "../engine";
import { DebugPanel, useDebugFeed } from "./DebugPanel";
import { ResultView } from "./ResultView";

/** Complete flow with the ready-made component. */
export function LivenessExample({ engine }: ExampleProps) {
  const [result, setResult] = useState<FacialCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [layout, setLayout] = useState<FaceLivenessLayout>("card");
  const [showLogo, setShowLogo] = useState(true);
  const [logoPosition, setLogoPosition] = useState<"bottom" | "top">("bottom");
  const [debug, setDebug] = useState(false);
  const [voice, setVoice] = useState(false);
  const feed = useDebugFeed();

  return (
    <div className="split">
      {layout === "fullscreen" && (
        <button type="button" className="fullscreen-close" onClick={() => setLayout("card")}>
          Sair da tela cheia
        </button>
      )}
      <FaceLiveness
        layout={layout}
        logo={showLogo ? <ExampleLogo /> : undefined}
        logoPosition={logoPosition}
        engine={engine}
        {...engineOptions}
        challenges={["blink", "open-mouth", "turn-left", "turn-right"]}
        randomChallenges
        // One picture per completed challenge + a GIF, returned in result.captures.
        captures={{ gif: { delayMs: 700 } }}
        voice={voice}
        onFrame={debug ? feed.onFrame : undefined}
        onProgress={debug ? feed.onProgress : undefined}
        onSuccess={(r) => {
          setError(null);
          setResult(r);
        }}
        onFailure={(r) => setResult(r)}
        onError={(e) => setError(`${e.code}: ${e.message}`)}
        // With face-api.js, "blink" is skipped: its landmarks don't follow the eyelids.
        onWarning={(w) => setWarning(`${w.code}: ${w.challenges.join(", ")}`)}
      />
      <aside className="panel">
        <h2>Aparência</h2>
        <div className="actions">
          <label className="field">
            Layout
            <select value={layout} onChange={(e) => setLayout(e.target.value as FaceLivenessLayout)}>
              <option value="card">card</option>
              <option value="fullscreen">fullscreen</option>
            </select>
          </label>
          <label className="field">
            Logo
            <select value={showLogo ? logoPosition : "none"} onChange={(e) => {
              const value = e.target.value;
              setShowLogo(value !== "none");
              if (value !== "none") setLogoPosition(value as "bottom" | "top");
            }}>
              <option value="bottom">embaixo</option>
              <option value="top">em cima</option>
              <option value="none">sem logo</option>
            </select>
          </label>
        </div>
        <p className="muted">O tema é escolhido no topo da página (FacialCheckProvider).</p>
        <label className="field field--inline">
          <input
            type="checkbox"
            checked={debug}
            onChange={(e) => {
              feed.reset();
              setDebug(e.target.checked);
            }}
          />
          Modo debug (valores ao vivo)
        </label>
        <label className="field field--inline">
          <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} />
          Ler instruções em voz alta
        </label>
        {debug && <DebugPanel snapshot={feed.snapshot} />}
        <h2>Callbacks</h2>
        {error && <p role="alert" className="error">onError → {error}</p>}
        {warning && <p className="muted">onWarning → {warning} (não suportado por esta engine)</p>}
        {result ? <ResultView result={result} /> : <p className="muted">O resultado de onSuccess / onFailure aparece aqui.</p>}
      </aside>
    </div>
  );
}

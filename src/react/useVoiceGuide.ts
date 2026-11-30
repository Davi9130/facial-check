import { useEffect, useRef } from "react";

/** Settings of the spoken instructions (`<FaceLiveness voice>`). */
export interface VoiceGuideOptions {
  /** BCP 47 language of the voice. Default: the UI locale (`pt-BR`, `en`, `es`, …). */
  lang?: string | undefined;
  /** Speech rate, 0.1–10. Default: `1`. */
  rate?: number | undefined;
  /** Volume, 0–1. Default: `1`. */
  volume?: number | undefined;
  /** Same text is not repeated within this time, in ms. Default: `5000`. */
  repeatAfterMs?: number | undefined;
}

/** A text must stay on screen this long before it is spoken (skips flickering hints). */
const SETTLE_MS = 350;

/**
 * Speaks `text` with the Web Speech API whenever it changes and stays the
 * same for a moment. A new text interrupts the one being spoken; the same text
 * is not repeated within `repeatAfterMs`. Does nothing when `enabled` is
 * falsy or the browser has no `speechSynthesis`. Speech stops on unmount.
 */
export function useVoiceGuide(text: string | null, enabled: boolean | VoiceGuideOptions | undefined, lang: string): void {
  const last = useRef<{ text: string; at: number } | null>(null);
  const options = typeof enabled === "object" ? enabled : {};
  const on = enabled !== undefined && enabled !== false;
  const voiceLang = options.lang ?? lang;
  const { rate = 1, volume = 1, repeatAfterMs = 5000 } = options;

  useEffect(() => {
    const synth = speechSynthesis();
    if (!on || !synth || !text) return;
    const timer = setTimeout(() => {
      const now = Date.now();
      const previous = last.current;
      if (previous && previous.text === text && now - previous.at < repeatAfterMs) return;
      const Utterance = (globalThis as { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance }).SpeechSynthesisUtterance;
      if (!Utterance) return;
      try {
        const utterance = new Utterance(text);
        utterance.lang = voiceLang;
        utterance.rate = rate;
        utterance.volume = volume;
        synth.cancel();
        synth.speak(utterance);
        last.current = { text, at: now };
      } catch {
        // Speech blocked or unavailable: the on-screen text is still there.
      }
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [on, text, voiceLang, rate, volume, repeatAfterMs]);

  useEffect(
    () => () => {
      if (on) speechSynthesis()?.cancel();
    },
    [on],
  );
}

function speechSynthesis(): SpeechSynthesis | null {
  const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  return synth && typeof synth.speak === "function" ? synth : null;
}

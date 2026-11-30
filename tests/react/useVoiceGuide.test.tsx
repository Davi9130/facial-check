import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVoiceGuide } from "../../src/react/useVoiceGuide";

class FakeUtterance {
  lang = "";
  rate = 1;
  volume = 1;
  constructor(readonly text: string) {}
}

let synth: { speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> };

beforeEach(() => {
  vi.useFakeTimers();
  synth = { speak: vi.fn(), cancel: vi.fn() };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const spoken = () => synth.speak.mock.calls.map(([u]) => (u as FakeUtterance).text);

describe("useVoiceGuide", () => {
  it("speaks a text once it settles, in the given language", () => {
    renderHook(() => useVoiceGuide("Pisque os olhos", true, "pt-BR"));
    expect(synth.speak).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(spoken()).toEqual(["Pisque os olhos"]);
    expect((synth.speak.mock.calls[0]?.[0] as FakeUtterance).lang).toBe("pt-BR");
  });

  it("skips texts that flicker, interrupts on change and does not repeat too soon", () => {
    const { rerender } = renderHook(({ text }) => useVoiceGuide(text, { rate: 1.2, repeatAfterMs: 5000 }, "en"), { initialProps: { text: "Smile" } });
    vi.advanceTimersByTime(400);
    rerender({ text: "Smile bigger" });
    vi.advanceTimersByTime(100); // flicker
    rerender({ text: "Smile" });
    vi.advanceTimersByTime(400); // same text within 5 s: not repeated
    rerender({ text: "Well done!" });
    vi.advanceTimersByTime(400);
    expect(spoken()).toEqual(["Smile", "Well done!"]);
    expect(synth.cancel).toHaveBeenCalled();
    expect((synth.speak.mock.calls[0]?.[0] as FakeUtterance).rate).toBe(1.2);
  });

  it("does nothing when disabled or unsupported, and stops speech on unmount", () => {
    renderHook(() => useVoiceGuide("Blink", false, "en"));
    vi.advanceTimersByTime(1000);
    expect(synth.speak).not.toHaveBeenCalled();

    const { unmount } = renderHook(() => useVoiceGuide("Blink", true, "en"));
    unmount();
    expect(synth.cancel).toHaveBeenCalled();

    vi.stubGlobal("speechSynthesis", undefined);
    renderHook(() => useVoiceGuide("Blink", true, "en"));
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  });
});

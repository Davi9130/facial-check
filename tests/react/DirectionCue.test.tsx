import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChallengeManager } from "../../src/challenges";
import { getInstruction } from "../../src/react/ChallengeInstructions";
import { DirectionCue, getTurnScreenSide } from "../../src/react/DirectionCue";
import { en, es, ptBR } from "../../src/react/locales";
import { resolveTexts } from "../../src/react/texts";
import { play, rep } from "../challenges/frames";

afterEach(cleanup);
const texts = resolveTexts();

describe("getTurnScreenSide", () => {
  it("follows the user's own side on a mirrored preview, the opposite unmirrored", () => {
    expect(getTurnScreenSide("turn-left")).toBe("left");
    expect(getTurnScreenSide("turn-right")).toBe("right");
    expect(getTurnScreenSide("turn-left", false)).toBe("right");
    expect(getTurnScreenSide("turn-right", false)).toBe("left");
    expect(getTurnScreenSide("blink")).toBeNull();
    expect(getTurnScreenSide(null)).toBeNull();
  });
});

describe("DirectionCue", () => {
  it("renders chevrons on the turn side, and nothing for other challenges", () => {
    const { container, rerender } = render(<DirectionCue challenge="turn-right" />);
    const cue = container.querySelector(".fc-direction-cue");
    expect(cue?.getAttribute("data-side")).toBe("right");
    expect(cue?.querySelectorAll("svg")).toHaveLength(3);
    rerender(<DirectionCue challenge="turn-right" hint="wrong-direction" />);
    expect(container.querySelector(".fc-direction-cue")?.getAttribute("data-hint")).toBe("wrong-direction");
    rerender(<DirectionCue challenge="smile" />);
    expect(container.querySelector(".fc-direction-cue")).toBeNull();
  });
});

describe("hints in the instructions", () => {
  it("shows the hint after feedback and blocking issues, before the challenge text", () => {
    expect(getInstruction({ status: "running", challenge: "turn-left", hint: "keep-turning" })).toEqual({ text: texts.hints["keep-turning"], tone: "action" });
    expect(getInstruction({ status: "running", challenge: "turn-left", hint: "wrong-direction" }).tone).toBe("warning");
    expect(getInstruction({ status: "running", challenge: "turn-left", hint: "look-straight" }).tone).toBe("info");
    expect(getInstruction({ status: "running", challenge: "turn-left", hint: "keep-turning", feedback: "done" }).tone).toBe("success");
    expect(getInstruction({ status: "running", challenge: "turn-left", hint: "keep-turning", faceIssues: ["no-face"] }).text).toBe(texts.issues["no-face"]);
    expect(getInstruction({ status: "running", challenge: "turn-left", hint: null }).text).toBe(texts.challenges["turn-left"]);
  });

  it("every built-in locale has every hint", () => {
    for (const locale of [ptBR, en, es]) {
      expect(Object.keys(locale.hints).sort()).toEqual(["keep-turning", "look-straight", "open-wider", "relax-face", "smile-bigger", "wrong-direction"]);
    }
  });

  it("ChallengeManager reports the hint in its progress", () => {
    const manager = new ChallengeManager({ challenges: ["turn-left"], randomChallenges: false, timeoutMs: 60_000 });
    const hints: (string | null)[] = [];
    manager.on("progress", (p) => hints.push(p.hint));
    manager.start({ timestamp: 0 });
    play((input, ts) => manager.update(input, ts), [...rep("neutral", 6), ...rep("yaw-right", 12)], 0);
    expect(hints).toContain("wrong-direction");
    expect(hints[0]).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { CHALLENGE_TYPES } from "../../src/challenges/catalog";
import {
  FACE_API_SUPPORTED_CHALLENGES,
  engineSupportedChallenges,
  filterChallengesForEngine,
} from "../../src/engines/capabilities";
import { FaceApiEngine } from "../../src/engines/FaceApiEngine";
import type { FaceEngine } from "../../src/engines/FaceEngine";
import { MediaPipeEngine } from "../../src/engines/MediaPipeEngine";

const custom = (supportedChallenges?: FaceEngine["supportedChallenges"]): FaceEngine => ({
  name: "custom",
  isLoaded: false,
  ...(supportedChallenges ? { supportedChallenges } : {}),
  load: async () => undefined,
  detect: async () => [],
  dispose: () => undefined,
});

describe("engine challenge capabilities", () => {
  it("face-api.js supports every challenge except blink", () => {
    expect(FACE_API_SUPPORTED_CHALLENGES).not.toContain("blink");
    expect([...FACE_API_SUPPORTED_CHALLENGES, "blink"].sort()).toEqual([...CHALLENGE_TYPES].sort());
    expect(new FaceApiEngine().supportedChallenges).toBe(FACE_API_SUPPORTED_CHALLENGES);
    expect(engineSupportedChallenges("face-api")).toBe(FACE_API_SUPPORTED_CHALLENGES);
  });

  it("MediaPipe and engines without supportedChallenges support every challenge, blink included", () => {
    expect((new MediaPipeEngine() as FaceEngine).supportedChallenges).toBeUndefined();
    expect(engineSupportedChallenges(new MediaPipeEngine())).toEqual(CHALLENGE_TYPES);
    expect(engineSupportedChallenges("mediapipe")).toContain("blink");
    expect(engineSupportedChallenges(custom())).toEqual(CHALLENGE_TYPES);
    expect(engineSupportedChallenges(custom(["smile"]))).toEqual(["smile"]);
  });

  it("filterChallengesForEngine splits the requested challenges, keeping their order", () => {
    expect(filterChallengesForEngine(["turn-left", "blink", "smile"], "face-api")).toEqual({
      challenges: ["turn-left", "smile"],
      unsupported: ["blink"],
    });
    expect(filterChallengesForEngine(["turn-left", "blink"], "mediapipe")).toEqual({
      challenges: ["turn-left", "blink"],
      unsupported: [],
    });
    expect(filterChallengesForEngine(undefined, "face-api").challenges).toEqual(FACE_API_SUPPORTED_CHALLENGES);
    expect(filterChallengesForEngine(["blink", "blink"], "face-api")).toEqual({ challenges: [], unsupported: ["blink"] });
  });

  it("keeps unknown names, so the challenge manager rejects them", () => {
    expect(filterChallengesForEngine(["jump" as never, "blink"], "face-api").challenges).toEqual(["jump"]);
  });
});

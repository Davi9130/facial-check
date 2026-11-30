/// <reference types="node" />
// The source scan below reads files with node:fs.
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ChallengeInstructions,
  DEFAULT_TEXTS,
  FaceCamera,
  FaceLiveness,
  FacialCheckProvider,
  LivenessProgress,
  en,
  es,
  getInstruction,
  getLocaleTexts,
  locales,
  ptBR,
  registerLocale,
  resolveLocale,
  resolveTexts,
  unregisterLocale,
  useLivenessTexts,
  type FaceLivenessProps,
  type LivenessTexts,
  type LivenessTextsInput,
} from "../../src/react";
import { domError } from "../camera/mocks";
import { PERFORM, rep } from "../challenges/frames";
import { deps, settle } from "./helpers";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  unregisterLocale("fr");
});

/** Every key path of a texts object, e.g. `challenges.blink`. */
function keyPaths(value: object, prefix = ""): string[] {
  return Object.entries(value).flatMap(([key, v]) =>
    typeof v === "object" && v !== null ? keyPaths(v, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

function values(texts: LivenessTexts): string[] {
  return [
    ...Object.values(texts).filter((v): v is string => typeof v === "string"),
    ...Object.values(texts.challenges),
    ...Object.values(texts.issues),
  ];
}

function config(d: ReturnType<typeof deps>, extra: Partial<FaceLivenessProps> = {}): FaceLivenessProps {
  return {
    engine: d.engine,
    camera: d.camera,
    analyzer: d.analyzer,
    scheduler: d.scheduler,
    now: d.now,
    challenges: ["blink", "open-mouth"],
    randomChallenges: false,
    maxFps: 1000,
    createSessionId: () => "session-1",
    ...extra,
  };
}

/** Every user-visible string of the DOM: text nodes and accessible attributes. */
function visibleStrings(container: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.tagName === "STYLE") continue;
    const text = node.textContent?.trim();
    if (text) out.push(text);
  }
  for (const el of container.querySelectorAll("*")) {
    for (const attr of ["aria-label", "title", "alt", "placeholder"]) {
      const value = el.getAttribute(attr)?.trim();
      if (value) out.push(value);
    }
  }
  return out;
}

/** Fails when a visible string is not one of the locale texts. */
function expectOnly(container: HTMLElement, texts: LivenessTexts) {
  const allowed = new Set(values(texts));
  const step = new RegExp(`^${texts.step.replace("{current}", "\\d+").replace("{total}", "\\d+")}$`);
  const stray = visibleStrings(container).filter((s) => !allowed.has(s) && !step.test(s));
  expect(stray).toEqual([]);
}

describe("built-in locales", () => {
  it("cover exactly the same keys, with no empty text", () => {
    const reference = keyPaths(ptBR).sort();
    for (const [code, texts] of Object.entries(locales)) {
      expect(keyPaths(texts).sort(), code).toEqual(reference);
      for (const value of values(texts)) expect(value.trim(), code).not.toBe("");
    }
  });

  it("keep the placeholders of every key", () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const texts of [en, es]) {
      expect(placeholders(texts.step)).toEqual(placeholders(ptBR.step));
    }
  });

  it("DEFAULT_TEXTS stays pt-BR and is returned by default", () => {
    expect(DEFAULT_TEXTS).toBe(ptBR);
    expect(resolveTexts()).toBe(ptBR);
    expect(getLocaleTexts("en")).toBe(en);
  });
});

describe("locale resolution", () => {
  it("matches case-insensitively, then by base language, then falls back to pt-BR", () => {
    expect(resolveLocale("EN")).toBe("en");
    expect(resolveLocale("es-AR")).toBe("es");
    expect(resolveLocale("de")).toBe("pt-BR");
    expect(resolveLocale(undefined)).toBe("pt-BR");
  });

  it("auto reads navigator.language", () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["es-MX"]);
    expect(resolveLocale("auto")).toBe("es");
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["ja-JP"]);
    expect(resolveLocale("auto")).toBe("pt-BR");
  });

  it("registerLocale adds a locale whose missing keys fall back to pt-BR", () => {
    registerLocale("fr", { start: "Commencer", challenges: { blink: "Clignez des yeux" } });
    const fr = resolveTexts(undefined, { locale: "fr-FR" });
    expect(fr.start).toBe("Commencer");
    expect(fr.challenges.blink).toBe("Clignez des yeux");
    expect(fr.challenges.smile).toBe(ptBR.challenges.smile);
    expect(fr.retry).toBe(ptBR.retry);
  });

  it("messages add or reword locales, and texts go on top of everything", () => {
    const texts = resolveTexts(
      { retry: "Again", challenges: { smile: "Big smile" } },
      { locale: "en", messages: { en: { start: "Go" }, it: { start: "Inizia" } } },
    );
    expect(texts.start).toBe("Go");
    expect(texts.retry).toBe("Again");
    expect(texts.challenges.smile).toBe("Big smile");
    expect(texts.challenges.blink).toBe(en.challenges.blink);
    expect(resolveTexts(undefined, { locale: "it", messages: { it: { start: "Inizia" } } }).start).toBe("Inizia");
  });

  it("ignores undefined values in partial overrides", () => {
    expect(resolveTexts({ start: undefined } as unknown as LivenessTextsInput, { locale: "es" }).start).toBe(es.start);
  });
});

describe("components", () => {
  it("translate with the locale prop and accept partial overrides on top", () => {
    const { rerender } = render(<ChallengeInstructions status="running" challenge="blink" locale="en" />);
    expect(screen.getByRole("status").textContent).toBe(en.challenges.blink);
    rerender(<ChallengeInstructions status="running" challenge="blink" locale="es" texts={{ challenges: { blink: "¡Parpadea!" } }} />);
    expect(screen.getByRole("status").textContent).toBe("¡Parpadea!");

    render(<LivenessProgress progress={10} total={3} locale="es" />);
    expect(screen.getByText("Paso 1 de 3")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toBe(es.progressLabel);
  });

  it("FaceCamera labels the preview in the chosen locale, keeping the label prop", () => {
    const { container, rerender } = render(<FaceCamera locale="en" />);
    expect(container.querySelector("video")?.getAttribute("aria-label")).toBe(en.cameraLabel);
    rerender(<FaceCamera />);
    expect(container.querySelector("video")?.getAttribute("aria-label")).toBe(ptBR.cameraLabel);
    rerender(<FaceCamera locale="en" label="Mine" />);
    expect(container.querySelector("video")?.getAttribute("aria-label")).toBe("Mine");
  });

  it("FacialCheckProvider sets the tree defaults; local props take precedence", () => {
    render(
      <FacialCheckProvider locale="en" texts={{ challenges: { smile: "Say cheese" } }}>
        <ChallengeInstructions status="running" challenge="smile" />
        <ChallengeInstructions status="running" challenge="blink" locale="es" />
        <FacialCheckProvider texts={{ challenges: { blink: "Blink!" } }}>
          <ChallengeInstructions status="running" challenge="blink" />
          <ChallengeInstructions status="running" challenge="smile" texts={{ challenges: { smile: "Local" } }} />
        </FacialCheckProvider>
      </FacialCheckProvider>,
    );
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual(["Say cheese", es.challenges.blink, "Blink!", "Local"]);
  });

  it("useLivenessTexts gives custom UIs the same texts", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <FacialCheckProvider locale="es" messages={{ es: { start: "Empezar" } }}>
        {children}
      </FacialCheckProvider>
    );
    const { result } = renderHook(() => useLivenessTexts({ texts: { retry: "Otra vez" } }), { wrapper });
    expect(result.current.start).toBe("Empezar");
    expect(result.current.retry).toBe("Otra vez");
    expect(getInstruction({ status: "running", challenge: "smile" }, result.current).text).toBe(es.challenges.smile);
  });
});

describe("FaceLiveness: no hardcoded text left", () => {
  it.each([["en", en] as const, ["es", es] as const])("%s: every visible string comes from the locale", async (code, texts) => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} locale={code} />);
    await settle();
    expect(container.querySelector(".fc-liveness")?.getAttribute("aria-label")).toBe(texts.title);
    expectOnly(container, texts); // start

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: texts.start }));
    });
    await settle();
    await d.play(rep("neutral", 2));
    expect(screen.getByRole("status").textContent).toBe(texts.challenges.blink);
    expectOnly(container, texts); // capture

    await d.play(PERFORM.blink);
    await d.play(PERFORM["open-mouth"]);
    expect(screen.getByText(texts.success)).toBeTruthy();
    expectOnly(container, texts); // success
  });

  it("translates the error screen", async () => {
    const d = deps();
    d.getUserMedia.mockRejectedValueOnce(domError("NotAllowedError"));
    const { container } = render(<FaceLiveness {...config(d, { autoStart: true })} locale="en" />);
    await settle();
    await settle();
    expect(screen.getByRole("alert").textContent).toBe(en.permissionDenied);
    expect(screen.getByRole("button", { name: en.retry })).toBeTruthy();
    expectOnly(container, en);
  });

  it("keeps the pt-BR UI with no new props", async () => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} />);
    await settle();
    expect(screen.getByText(ptBR.description)).toBeTruthy();
    expectOnly(container, ptBR);
  });

  it("applies partial texts on top of the locale", async () => {
    const d = deps();
    render(<FaceLiveness {...config(d)} locale="en" texts={{ start: "Verify me" }} />);
    await settle();
    expect(screen.getByRole("button", { name: "Verify me" })).toBeTruthy();
    expect(screen.getByText(en.description)).toBeTruthy();
  });

  it("source scan: React components have no literal text in JSX", () => {
    const dir = join(__dirname, "../../src/react");
    const files = readdirSync(dir).filter((f) => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      // Text between JSX tags, e.g. `<span>Hello</span>`.
      const jsxText = [...source.matchAll(/<\/?[A-Za-z][^<>]*>([^<>{}]*\p{L}[^<>{}]*)<\//gu)].map((m) => m[1]?.trim());
      // Literal accessible attributes, e.g. `aria-label="Hello"`.
      const attrs = [...source.matchAll(/\b(?:aria-label|title|alt|placeholder|label)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
      // Default values of text props, e.g. `label = "Hello"`.
      const defaults = [...source.matchAll(/\b(?:label|text|title)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
      expect([...jsxText, ...attrs, ...defaults].filter(Boolean), file).toEqual([]);
    }
  });
});

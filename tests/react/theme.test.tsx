import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  ChallengeInstructions,
  FaceCamera,
  FaceGuide,
  FaceLiveness,
  FacialCheckProvider,
  LivenessProgress,
  createTheme,
  darkTheme,
  defaultTheme,
  themeToCssVars,
  useFacialCheckTheme,
  type FaceLivenessProps,
} from "../../src/react";
import { deps, settle } from "./helpers";

afterEach(cleanup);

function config(d: ReturnType<typeof deps>, extra: Partial<FaceLivenessProps> = {}): FaceLivenessProps {
  return {
    engine: d.engine,
    camera: d.camera,
    analyzer: d.analyzer,
    scheduler: d.scheduler,
    now: d.now,
    challenges: ["open-mouth"],
    randomChallenges: false,
    maxFps: 1000,
    createSessionId: () => "session-1",
    ...extra,
  };
}

function q<T extends Element = HTMLElement>(container: ParentNode, selector: string): T {
  const el = container.querySelector<T>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

const root = (container: HTMLElement) => q(container, ".fc-liveness");

/** Relative luminance contrast ratio of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const channel = (i: number) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [la, lb] = [lum(a), lum(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe("createTheme", () => {
  it("deep-merges over the default theme without mutating it", () => {
    const theme = createTheme({ colors: { primary: "#7c3aed" }, guide: { style: "dashed" } });
    expect(theme.colors.primary).toBe("#7c3aed");
    expect(theme.colors.success).toBe(defaultTheme.colors.success);
    expect(theme.guide).toEqual({ ...defaultTheme.guide, style: "dashed" });
    expect(theme.radius).toBe(defaultTheme.radius);
    expect(defaultTheme.colors.primary).toBe("#2563eb");
  });

  it("ignores undefined values and accepts another base", () => {
    const theme = createTheme({ colors: { primary: undefined, error: "#f00" } }, darkTheme);
    expect(theme.colors.primary).toBe(darkTheme.colors.primary);
    expect(theme.colors.error).toBe("#f00");
    expect(createTheme()).toEqual(defaultTheme);
  });

  it("maps every token to a --fc-* variable", () => {
    const vars = themeToCssVars(createTheme({ guide: { width: 6, style: "dotted" } }));
    expect(vars["--fc-primary"]).toBe("#2563eb");
    expect(vars["--fc-guide-width"]).toBe("6");
    expect(vars["--fc-guide-dash"]).not.toBe("none");
    expect(themeToCssVars(defaultTheme)["--fc-guide-dash"]).toBe("none");
  });

  it("keeps the text readable in the default and dark themes", () => {
    for (const theme of [defaultTheme, darkTheme]) {
      const { colors } = theme;
      expect(contrast(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.muted, colors.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.primary, colors.background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("FaceLiveness theme", () => {
  it("sets no theme variable and keeps the card layout without new props", async () => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} />);
    await settle();
    const el = root(container);
    expect(el.dataset.layout).toBe("card");
    expect(el.style.getPropertyValue("--fc-primary")).toBe("");
    expect(el.style.position).toBe("");
    expect(container.querySelector(".fc-liveness__logo")).toBeNull();
    // Building blocks inherit the root variables: none of them sets its own.
    expect(q<HTMLElement>(container, ".fc-camera").style.getPropertyValue("--fc-primary")).toBe("");
  });

  it("applies a theme prop as CSS variables on the root only", async () => {
    const d = deps();
    const theme = createTheme({ colors: { primary: "#7c3aed" } });
    const { container } = render(<FaceLiveness {...config(d)} theme={theme} />);
    await settle();
    const el = root(container);
    expect(el.style.getPropertyValue("--fc-primary")).toBe("#7c3aed");
    expect(el.style.getPropertyValue("--fc-success")).toBe(defaultTheme.colors.success);
    expect(q<HTMLElement>(container, ".fc-camera").style.getPropertyValue("--fc-primary")).toBe("");
    expect(q<SVGElement>(container, ".fc-guide").style.getPropertyValue("--fc-primary")).toBe("");
  });

  it("applies darkTheme", async () => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} theme={darkTheme} />);
    await settle();
    expect(root(container).style.getPropertyValue("--fc-background")).toBe(darkTheme.colors.background);
    expect(root(container).style.getPropertyValue("--fc-text")).toBe(darkTheme.colors.text);
  });

  it("resolves props > provider > default, and style still overrides variables", async () => {
    const d = deps();
    const { container } = render(
      <FacialCheckProvider theme={darkTheme}>
        <FaceLiveness {...config(d)} theme={{ colors: { primary: "#ff0000" } }} style={{ ["--fc-radius" as string]: "2px" }} />
      </FacialCheckProvider>,
    );
    await settle();
    const el = root(container);
    expect(el.style.getPropertyValue("--fc-primary")).toBe("#ff0000");
    expect(el.style.getPropertyValue("--fc-background")).toBe(darkTheme.colors.background);
    expect(el.style.getPropertyValue("--fc-radius")).toBe("2px");
  });

  it("inherits a partial theme from nested providers", () => {
    let seen = defaultTheme;
    function Probe() {
      seen = useFacialCheckTheme();
      return null;
    }
    render(
      <FacialCheckProvider theme={{ colors: { primary: "#111111" } }}>
        <FacialCheckProvider theme={{ radius: "4px" }}>
          <Probe />
        </FacialCheckProvider>
      </FacialCheckProvider>,
    );
    expect(seen.colors.primary).toBe("#111111");
    expect(seen.radius).toBe("4px");
    expect(seen.colors.text).toBe(defaultTheme.colors.text);
  });

  it("themes standalone building blocks from the provider", () => {
    const { container } = render(
      <FacialCheckProvider theme={{ colors: { primary: "#123456" } }}>
        <FaceCamera />
        <FaceGuide />
        <ChallengeInstructions status="idle" />
        <LivenessProgress progress={10} />
      </FacialCheckProvider>,
    );
    for (const selector of [".fc-camera", ".fc-guide", ".fc-instructions", ".fc-progress"]) {
      expect(q(container, selector).style.getPropertyValue("--fc-primary")).toBe("#123456");
    }
  });

  it("draws the guide with the theme tokens", () => {
    const { container, rerender } = render(<FaceGuide state="idle" theme={{ guide: { color: "#00ff00", width: 6, style: "dashed" } }} />);
    const svg = q<SVGElement>(container, ".fc-guide");
    expect(svg.style.getPropertyValue("--fc-guide-color")).toBe("#00ff00");
    expect(svg.style.getPropertyValue("--fc-guide-width")).toBe("6");
    expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMid slice");
    rerender(<FaceGuide fit="contain" />);
    expect(q(container, ".fc-guide").getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
  });
});

describe("FaceLiveness layout and logo", () => {
  it("renders an image logo at the bottom by default", async () => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} logo={{ src: "/logo.svg", alt: "Acme", height: 24 }} />);
    await settle();
    const logo = q<HTMLElement>(container, ".fc-liveness__logo");
    expect(logo.dataset.position).toBe("bottom");
    expect(root(container).lastElementChild).toBe(logo);
    const img = screen.getByAltText("Acme") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("/logo.svg");
    expect(img.style.height).toBe("24px");
  });

  it("renders a node logo at the top", async () => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} logo={<b data-testid="brand">Acme</b>} logoPosition="top" />);
    await settle();
    const logo = q<HTMLElement>(container, ".fc-liveness__logo");
    expect(logo.dataset.position).toBe("top");
    expect(root(container).firstElementChild).toBe(logo);
    expect(screen.getByTestId("brand").textContent).toBe("Acme");
  });

  it("fullscreen: camera fills the screen, oval contained, logo and panels outside the frame", async () => {
    const d = deps();
    const { container } = render(
      <FaceLiveness {...config(d, { autoStart: true })} layout="fullscreen" theme={darkTheme} logo={{ src: "/logo.svg", alt: "Acme" }} />,
    );
    await settle();
    const el = root(container);
    expect(el.dataset.layout).toBe("fullscreen");
    expect(el.dataset.phase).toBe("capture");
    expect(el.style.position).toBe("fixed");
    expect(el.style.getPropertyValue("--fc-background")).toBe(darkTheme.colors.background);

    const stage = q<HTMLElement>(container, ".fc-liveness__stage");
    const parts = Array.from(stage.children).map((c) => c.className.split(" ").find((n) => n.startsWith("fc-liveness__")));
    // Instructions on top, the oval in its own area, the logo at the bottom: they never overlap.
    expect(parts).toEqual(["fc-liveness__panel", "fc-liveness__frame", "fc-liveness__logo"]);
    expect(stage.firstElementChild?.querySelector(".fc-instructions")).not.toBeNull();
    expect(stage.firstElementChild?.querySelector(".fc-progress")).not.toBeNull();
    expect(q(container, ".fc-liveness__frame .fc-guide").getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    expect(q<HTMLElement>(container, ".fc-camera").style.borderRadius).toBe("0px");
  });

  it("fullscreen start screen shows the actions panel above the logo", async () => {
    const d = deps();
    const { container } = render(<FaceLiveness {...config(d)} layout="fullscreen" logo="Acme" logoPosition="top" />);
    await settle();
    const stage = q<HTMLElement>(container, ".fc-liveness__stage");
    const parts = Array.from(stage.children).map((c) => c.className.split(" ").find((n) => n.startsWith("fc-liveness__")));
    expect(parts).toEqual(["fc-liveness__logo", "fc-liveness__frame", "fc-liveness__panel"]);
    expect(stage.lastElementChild?.classList.contains("fc-liveness__actions")).toBe(true);
    expect(screen.getByRole("button")).toBeTruthy();
  });
});

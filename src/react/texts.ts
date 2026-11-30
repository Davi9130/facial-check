import type { FaceAnalysisIssue } from "../types/analysis.types";
import type { ChallengeHint, ChallengeType } from "../types/challenge.types";
import { locales, ptBR, type BuiltinLocale } from "./locales";

/**
 * Every text shown by the React components.
 *
 * Built-in locales: `pt-BR` (default), `en` and `es`. Choose one with the
 * `locale` prop (or `FacialCheckProvider`), and reword any key with the
 * partial `texts` prop, applied on top of the chosen locale.
 *
 * Placeholders are written as `{name}` and replaced with `formatText()`;
 * only the keys documented below have them.
 */
export interface LivenessTexts {
  /** Accessible label of the `FaceLiveness` root. */
  title: string;
  /** Start screen text. */
  description: string;
  /** Start button. */
  start: string;
  /** Retry button (after a failure, an error or a stop). */
  retry: string;
  /** Loading the engine / models. */
  loading: string;
  /** Waiting for the camera to open. */
  openingCamera: string;
  /** No face yet. */
  waitingFace: string;
  /** PAD analysis running. */
  analyzing: string;
  /** Session completed. */
  success: string;
  /** A challenge failed. */
  failure: string;
  /** Session stopped by `stop()`. */
  stopped: string;
  /** Feedback after a challenge is completed. */
  challengeDone: string;
  /** Feedback after a failed attempt that will be retried. */
  challengeRetry: string;
  /** Step label. Placeholders: `{current}` (current step, 1-based) and `{total}` (number of challenges). */
  step: string;
  /** Countdown of the last seconds of an attempt. Placeholder: `{seconds}`. */
  timeLeft: string;
  /** Accessible label of the progress bar. */
  progressLabel: string;
  /** Accessible label of the camera preview (`FaceCamera`). */
  cameraLabel: string;
  /** Camera permission denied. */
  permissionDenied: string;
  /** No camera on the device. */
  cameraNotFound: string;
  /** Any other camera error. */
  cameraError: string;
  /** Face engine / models failed to load. */
  engineError: string;
  /** Any other error. */
  genericError: string;
  /** Instruction of each challenge. */
  challenges: Record<ChallengeType, string>;
  /** Live face issues (distance, framing, …). */
  issues: Record<FaceAnalysisIssue, string>;
  /** Live guidance while a head movement runs (see `ChallengeHint`). */
  hints: Record<ChallengeHint, string>;
}

/** Default texts (pt-BR). Same object as `ptBR`. */
export const DEFAULT_TEXTS: LivenessTexts = ptBR;

/** Partial `texts` prop: nested maps can also be partial. */
export type LivenessTextsInput = Partial<Omit<LivenessTexts, "challenges" | "issues" | "hints">> & {
  challenges?: Partial<LivenessTexts["challenges"]> | undefined;
  issues?: Partial<LivenessTexts["issues"]> | undefined;
  hints?: Partial<LivenessTexts["hints"]> | undefined;
};

/**
 * Locale code: a built-in one (`"pt-BR"`, `"en"`, `"es"`), one registered with
 * `registerLocale()` / `messages`, or `"auto"` (reads `navigator.language`).
 */
export type LivenessLocale = BuiltinLocale | "auto" | (string & {});

/** Extra locales by code, e.g. `{ fr: { start: "Commencer", … } }`. Missing keys fall back to pt-BR. */
export type LocaleMessages = Record<string, LivenessTextsInput>;

/** Locale options accepted by the components, the provider and `useLivenessTexts()`. */
export interface LivenessTextsOptions {
  /** Default: `"pt-BR"`. */
  locale?: LivenessLocale | undefined;
  /** Extra (or reworded) locales, by code. */
  messages?: LocaleMessages | undefined;
}

/** Locale used when nothing is set and as the fallback of every missing key. */
export const DEFAULT_LOCALE: BuiltinLocale = "pt-BR";

const registry = new Map<string, LivenessTextsInput>();

/**
 * Registers an extra locale (or rewords a built-in one) for every component.
 * Missing keys fall back to pt-BR. Call it before rendering.
 *
 * ```ts
 * registerLocale("fr", { start: "Commencer", challenges: { blink: "Clignez des yeux" } });
 * ```
 */
export function registerLocale(code: string, texts: LivenessTextsInput): void {
  registry.set(code, texts);
}

/** Removes a locale added with `registerLocale()` (built-in locales stay). */
export function unregisterLocale(code: string): void {
  registry.delete(code);
}

/** Merges partial texts over complete ones (nested maps included). */
export function mergeTexts(base: LivenessTexts, ...layers: (LivenessTextsInput | undefined)[]): LivenessTexts {
  let result = base;
  for (const layer of layers) {
    if (!layer) continue;
    const { challenges, issues, hints, ...rest } = layer;
    result = {
      ...result,
      ...stripUndefined(rest),
      challenges: { ...result.challenges, ...stripUndefined(challenges) },
      issues: { ...result.issues, ...stripUndefined(issues) },
      hints: { ...result.hints, ...stripUndefined(hints) },
    };
  }
  return result;
}

/** Merges two partial `texts` inputs; `top` wins. */
export function mergeTextsInput(base: LivenessTextsInput | undefined, top: LivenessTextsInput | undefined): LivenessTextsInput | undefined {
  if (!base) return top;
  if (!top) return base;
  return {
    ...base,
    ...stripUndefined(top),
    challenges: { ...base.challenges, ...stripUndefined(top.challenges) },
    issues: { ...base.issues, ...stripUndefined(top.issues) },
    hints: { ...base.hints, ...stripUndefined(top.hints) },
  };
}

function stripUndefined<T extends object>(value: T | undefined): Partial<T> {
  if (!value) return {};
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Preferred language of the browser, or `undefined` outside a browser. */
function browserLanguage(): string | undefined {
  if (typeof navigator === "undefined") return undefined;
  return navigator.languages?.[0] ?? navigator.language ?? undefined;
}

function findKey(code: string, keys: Iterable<string>): string | undefined {
  const lower = code.toLowerCase();
  for (const key of keys) if (key.toLowerCase() === lower) return key;
  return undefined;
}

/** Layers of a locale code (built-in, registered, `messages`), or `null` when unknown. */
function localeLayers(code: string, messages: LocaleMessages | undefined): LivenessTextsInput[] | null {
  const builtin = findKey(code, Object.keys(locales)) as BuiltinLocale | undefined;
  const registered = findKey(code, registry.keys());
  const extra = messages ? findKey(code, Object.keys(messages)) : undefined;
  if (!builtin && !registered && !extra) return null;
  return [
    builtin ? locales[builtin] : undefined,
    registered ? registry.get(registered) : undefined,
    extra ? messages?.[extra] : undefined,
  ].filter((layer): layer is LivenessTextsInput => !!layer);
}

/**
 * Resolves a locale code to the code actually used: exact match first
 * (case-insensitive), then the base language (`"en-US"` → `"en"`), then pt-BR.
 * `"auto"` reads `navigator.language`.
 */
export function resolveLocale(locale: LivenessLocale | undefined, messages?: LocaleMessages): string {
  const code = locale === "auto" ? browserLanguage() : locale;
  if (!code) return DEFAULT_LOCALE;
  for (const candidate of [code, code.split(/[-_]/)[0] ?? code]) {
    if (localeLayers(candidate, messages)) {
      return findKey(candidate, [...Object.keys(messages ?? {}), ...registry.keys(), ...Object.keys(locales)]) ?? candidate;
    }
  }
  return DEFAULT_LOCALE;
}

/** Complete texts of a locale (missing keys come from pt-BR). */
export function getLocaleTexts(locale?: LivenessLocale, messages?: LocaleMessages): LivenessTexts {
  const code = resolveLocale(locale, messages);
  const layers = localeLayers(code, messages) ?? [];
  if (layers.length === 1 && layers[0] === locales[code as BuiltinLocale]) return locales[code as BuiltinLocale];
  return mergeTexts(DEFAULT_TEXTS, ...layers);
}

/**
 * Final texts: the chosen locale (pt-BR by default) with the partial
 * `texts` override on top. Pure, usable outside React.
 *
 * ```ts
 * resolveTexts({ start: "Go" }, { locale: "en" });
 * ```
 */
export function resolveTexts(texts?: LivenessTextsInput, options: LivenessTextsOptions = {}): LivenessTexts {
  const base = getLocaleTexts(options.locale, options.messages);
  return texts ? mergeTexts(base, texts) : base;
}

/** Replaces the `{name}` placeholders of a text. Unknown placeholders are kept. */
export function formatText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

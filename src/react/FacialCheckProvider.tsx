import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import { createTheme, defaultTheme, themeStyle, type FacialCheckTheme, type FacialCheckThemeInput } from "./theme";
import {
  mergeTextsInput,
  resolveTexts,
  type LivenessLocale,
  type LivenessTexts,
  type LivenessTextsInput,
  type LocaleMessages,
} from "./texts";

/** Configuration shared by every `facial-check` component below the provider. */
export interface FacialCheckConfigValue {
  /** Default: `"pt-BR"`. */
  locale?: LivenessLocale | undefined;
  /** Partial override applied on top of the locale. */
  texts?: LivenessTextsInput | undefined;
  /** Extra (or reworded) locales, by code. */
  messages?: LocaleMessages | undefined;
  /**
   * Visual theme (a full `FacialCheckTheme` such as `darkTheme`, or a partial
   * one). Merged over the provider theme, which is merged over `defaultTheme`.
   */
  theme?: FacialCheckTheme | FacialCheckThemeInput | undefined;
}

export interface FacialCheckProviderProps extends FacialCheckConfigValue {
  children?: ReactNode;
}

const FacialCheckContext = createContext<FacialCheckConfigValue>({});

/**
 * Optional provider: sets `locale` / `texts` / `messages` / `theme` for the whole tree.
 * Props passed to a component take precedence over the provider.
 * Nested providers inherit from the outer one.
 *
 * ```tsx
 * <FacialCheckProvider locale="en" texts={{ start: "Verify" }}>
 *   <FaceLiveness />
 * </FacialCheckProvider>
 * ```
 */
export function FacialCheckProvider({ locale, texts, messages, theme, children }: FacialCheckProviderProps) {
  const parent = useContext(FacialCheckContext);
  const value = useMemo<FacialCheckConfigValue>(
    () => ({
      locale: locale ?? parent.locale,
      texts: mergeTextsInput(parent.texts, texts),
      messages: parent.messages || messages ? { ...parent.messages, ...messages } : undefined,
      theme: theme ? createTheme(theme, parent.theme ? createTheme(parent.theme) : defaultTheme) : parent.theme,
    }),
    [parent, locale, texts, messages, theme],
  );
  return <FacialCheckContext.Provider value={value}>{children}</FacialCheckContext.Provider>;
}

/** Raw configuration of the nearest `FacialCheckProvider` (empty without one). */
export function useFacialCheckConfig(): FacialCheckConfigValue {
  return useContext(FacialCheckContext);
}

/**
 * Final texts for a custom UI: provider configuration, overridden by the
 * given options. Same resolution as the built-in components.
 *
 * ```tsx
 * const texts = useLivenessTexts();
 * const { text } = getInstruction({ status, challenge }, texts);
 * ```
 */
export function useLivenessTexts(options: FacialCheckConfigValue = {}): LivenessTexts {
  const ctx = useContext(FacialCheckContext);
  const { locale, texts, messages } = options;
  return useMemo(
    () =>
      resolveTexts(mergeTextsInput(ctx.texts, texts), {
        locale: locale ?? ctx.locale,
        messages: ctx.messages || messages ? { ...ctx.messages, ...messages } : undefined,
      }),
    [ctx, locale, texts, messages],
  );
}

/**
 * Theme already applied (as CSS variables) by an enclosing component such as
 * `FaceLiveness`: its building blocks inherit the variables instead of
 * setting them again.
 */
const ThemeScopeContext = createContext<FacialCheckTheme | null>(null);

/** @internal Marks the subtree as themed by its root. */
export const ThemeScope = ThemeScopeContext.Provider;

/**
 * Final theme for a custom UI: `theme` merged over the provider theme,
 * merged over `defaultTheme`. Same resolution as the built-in components.
 */
export function useFacialCheckTheme(theme?: FacialCheckTheme | FacialCheckThemeInput): FacialCheckTheme {
  const ctx = useContext(FacialCheckContext);
  const scope = useContext(ThemeScopeContext);
  return useMemo(() => {
    const base = scope ?? (ctx.theme ? createTheme(ctx.theme) : defaultTheme);
    return theme ? createTheme(theme, base) : base;
  }, [ctx.theme, scope, theme]);
}

/**
 * @internal CSS variables a component must set on its root: the resolved
 * theme when one is given (prop or provider) and no enclosing component has
 * already applied it; `undefined` otherwise, so the default look (and plain
 * CSS overrides of `--fc-*`) stay untouched.
 */
export function useThemeVars(theme?: FacialCheckTheme | FacialCheckThemeInput): { theme: FacialCheckTheme; vars: CSSProperties | undefined } {
  const ctx = useContext(FacialCheckContext);
  const scope = useContext(ThemeScopeContext);
  const resolved = useFacialCheckTheme(theme);
  const apply = !!theme || (!scope && !!ctx.theme);
  const vars = useMemo(() => (apply ? themeStyle(resolved) : undefined), [apply, resolved]);
  return { theme: resolved, vars };
}

import { createContext, useContext, useMemo, type ReactNode } from "react";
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
}

export interface FacialCheckProviderProps extends FacialCheckConfigValue {
  children?: ReactNode;
}

const FacialCheckContext = createContext<FacialCheckConfigValue>({});

/**
 * Optional provider: sets `locale` / `texts` / `messages` for the whole tree.
 * Props passed to a component take precedence over the provider.
 * Nested providers inherit from the outer one.
 *
 * ```tsx
 * <FacialCheckProvider locale="en" texts={{ start: "Verify" }}>
 *   <FaceLiveness />
 * </FacialCheckProvider>
 * ```
 */
export function FacialCheckProvider({ locale, texts, messages, children }: FacialCheckProviderProps) {
  const parent = useContext(FacialCheckContext);
  const value = useMemo<FacialCheckConfigValue>(
    () => ({
      locale: locale ?? parent.locale,
      texts: mergeTextsInput(parent.texts, texts),
      messages: parent.messages || messages ? { ...parent.messages, ...messages } : undefined,
    }),
    [parent, locale, texts, messages],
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

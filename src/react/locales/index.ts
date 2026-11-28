import { en } from "./en";
import { es } from "./es";
import { ptBR } from "./pt-BR";

export { en, es, ptBR };

/** Locales shipped with the package. */
export const locales = { "pt-BR": ptBR, en, es } as const;

/** Code of a locale shipped with the package. */
export type BuiltinLocale = keyof typeof locales;

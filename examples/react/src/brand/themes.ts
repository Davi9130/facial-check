import { createTheme, darkTheme, defaultTheme, type FacialCheckTheme } from "facial-check/react";

export type ThemeName = "default" | "dark" | "custom";

/** Custom theme: a partial theme merged over the default one with `createTheme`. */
export const customTheme = createTheme({
  colors: { primary: "#7c3aed", success: "#059669", track: "#ede9fe" },
  radius: "24px",
  guide: { color: "rgba(237, 233, 254, 0.95)", width: 5, style: "dashed" },
});

export const THEMES: Record<ThemeName, FacialCheckTheme> = {
  default: defaultTheme,
  dark: darkTheme,
  custom: customTheme,
};

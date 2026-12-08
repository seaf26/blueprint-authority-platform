const THEME_MODE_OPTIONS = [
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
  { label: "System", value: "system" },
] as const;

export const THEME_MODE_VALUES = THEME_MODE_OPTIONS.map((o) => o.value);
export type ThemeMode = (typeof THEME_MODE_VALUES)[number];
export type ResolvedThemeMode = "light" | "dark";

// --- generated:themePresets:start ---

export const THEME_PRESET_OPTIONS = [
  {
    label: "Default",
    value: "default",
    primary: {
      light: "#141413",
      dark: "#f5f5f2",
    },
  },
  {
    label: "Blueprint",
    value: "blueprint",
    primary: {
      light: "#141413",
      dark: "#f5f5f2",
    },
  },
  {
    label: "Brutalist",
    value: "brutalist",
    primary: {
      light: "oklch(0.6489 0.237 26.9728)",
      dark: "oklch(0.7044 0.1872 23.1858)",
    },
  },
  {
    label: "Copper",
    value: "copper",
    primary: {
      light: "oklch(0.6 0.14 50)",
      dark: "oklch(0.7 0.12600000000000003 50)",
    },
  },
  {
    label: "Desert Gold",
    value: "desert-gold",
    primary: {
      light: "oklch(0.78 0.16 80)",
      dark: "oklch(0.82 0.14400000000000002 80)",
    },
  },
  {
    label: "Emerald",
    value: "emerald",
    primary: {
      light: "oklch(0.56 0.15 160)",
      dark: "oklch(0.66 0.135 160)",
    },
  },
  {
    label: "Fuchsia",
    value: "fuchsia",
    primary: {
      light: "oklch(0.6 0.24 330)",
      dark: "oklch(0.7 0.216 330)",
    },
  },
  {
    label: "Nile Teal",
    value: "nile",
    primary: {
      light: "oklch(0.56 0.12 195)",
      dark: "oklch(0.66 0.108 195)",
    },
  },
  {
    label: "Ocean Blue",
    value: "ocean",
    primary: {
      light: "oklch(0.55 0.19 252)",
      dark: "oklch(0.65 0.171 252)",
    },
  },
  {
    label: "Rose",
    value: "rose",
    primary: {
      light: "oklch(0.6 0.2 8)",
      dark: "oklch(0.7 0.18000000000000002 8)",
    },
  },
  {
    label: "Royal Violet",
    value: "royal",
    primary: {
      light: "oklch(0.52 0.22 295)",
      dark: "oklch(0.62 0.198 295)",
    },
  },
  {
    label: "Soft Pop",
    value: "soft-pop",
    primary: {
      light: "oklch(0.5106 0.2301 276.9656)",
      dark: "oklch(0.6801 0.1583 276.9349)",
    },
  },
  {
    label: "Tangerine",
    value: "tangerine",
    primary: {
      light: "oklch(0.64 0.17 36.44)",
      dark: "oklch(0.64 0.17 36.44)",
    },
  },
] as const;

export const THEME_PRESET_VALUES = THEME_PRESET_OPTIONS.map((p) => p.value);

export type ThemePreset = (typeof THEME_PRESET_OPTIONS)[number]["value"];

// --- generated:themePresets:end ---

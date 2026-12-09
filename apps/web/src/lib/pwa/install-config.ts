/**
 * Installable web app (add to home screen) settings shared by the manifest and the icon routes.
 * Owner decision 7 Dec 2026: an installable web app first, no App Store / Play Store app.
 */

/** Brand colours, matching the default theme tokens in `src/app/globals.css`. */
export const PWA_COLORS = {
  /** `--primary` / `--foreground` (light). Used for the icon tile and the phone status bar. */
  ink: "#141413",
  /** `--background` (light). Used for the splash screen and the mark on the icon tile. */
  paper: "#fafaf8",
} as const;

export const PWA_ICON_VARIANTS = {
  "icon-192.png": { size: 192, purpose: "any", markScale: 0.66 },
  "icon-512.png": { size: 512, purpose: "any", markScale: 0.66 },
  // Maskable icons are cropped to a circle or squircle: keep the mark well inside the central 80% safe zone.
  "maskable-192.png": { size: 192, purpose: "maskable", markScale: 0.5 },
  "maskable-512.png": { size: 512, purpose: "maskable", markScale: 0.5 },
} as const;

export type PwaIconName = keyof typeof PWA_ICON_VARIANTS;

export const PWA_ICON_PATH_PREFIX = "/pwa-icons/";

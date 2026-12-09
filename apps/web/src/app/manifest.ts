import type { MetadataRoute } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { PWA_COLORS, PWA_ICON_PATH_PREFIX, PWA_ICON_VARIANTS } from "@/lib/pwa/install-config";

/** Web app manifest: lets site staff add Blueprint Authority to a phone home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: APP_CONFIG.name,
    short_name: "Blueprint",
    description: APP_CONFIG.meta.description,
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    dir: "auto",
    lang: "en",
    background_color: PWA_COLORS.paper,
    theme_color: PWA_COLORS.ink,
    categories: ["business", "productivity"],
    icons: Object.entries(PWA_ICON_VARIANTS).map(([name, { size, purpose }]) => ({
      src: `${PWA_ICON_PATH_PREFIX}${name}`,
      sizes: `${size}x${size}`,
      type: "image/png",
      purpose,
    })),
  };
}

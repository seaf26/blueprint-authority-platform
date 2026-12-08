import type { MetadataRoute } from "next";

import { APP_CONFIG } from "@/config/app-config";

/** The public website's pages, most important first. Each page serves English and Arabic at the same address. */
const PUBLIC_ROUTES: ReadonlyArray<{ path: string; priority: number }> = [
  { path: "/", priority: 1 },
  { path: "/features", priority: 0.9 },
  { path: "/use-cases", priority: 0.8 },
  { path: "/works-with", priority: 0.8 },
  { path: "/auth/v2/login", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PUBLIC_ROUTES.map(({ path, priority }) => ({
    url: `${APP_CONFIG.siteUrl}${path}`,
    lastModified,
    changeFrequency: "monthly",
    priority,
  }));
}

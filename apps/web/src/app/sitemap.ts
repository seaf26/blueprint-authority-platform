import type { MetadataRoute } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { PUBLIC_PAGES, sitePath } from "@/lib/site-paths";

/** The public website's pages (English addresses), most important first; each also has an Arabic address under /ar. */
const PUBLIC_ROUTES: ReadonlyArray<{ path: string; priority: number }> = [
  { path: "/", priority: 1 },
  { path: "/features", priority: 0.9 },
  { path: "/use-cases", priority: 0.8 },
  { path: "/works-with", priority: 0.8 },
  { path: "/plan", priority: 0.8 },
  { path: "/security", priority: 0.7 },
  { path: "/docs", priority: 0.7 },
  { path: "/auth/v2/login", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const url = (path: string) => `${APP_CONFIG.siteUrl}${path}`;
  return PUBLIC_ROUTES.flatMap(({ path, priority }) => {
    // Sign-in has one address; the website pages have an English and an Arabic one.
    if (!(PUBLIC_PAGES as readonly string[]).includes(path)) {
      return [{ url: url(path), lastModified, changeFrequency: "monthly" as const, priority }];
    }
    const languages = { en: url(path), ar: url(sitePath("ar", path)) };
    return [path, sitePath("ar", path)].map((address) => ({
      url: url(address),
      lastModified,
      changeFrequency: "monthly" as const,
      priority,
      alternates: { languages },
    }));
  });
}

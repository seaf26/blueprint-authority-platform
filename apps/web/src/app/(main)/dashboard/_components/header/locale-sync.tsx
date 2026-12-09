"use client";

import { useEffect } from "react";

import { usePathname, useRouter } from "next/navigation";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { currentDashboardLocale } from "./locale-actions";

/**
 * The sidebar and header are drawn once and kept while pages change. When the language is changed somewhere else
 * (another tab, or the Arabic website), redraw the whole dashboard so it never shows two languages at once.
 */
export function DashboardLocaleSync({ locale }: { locale: DashboardLocale }) {
  const router = useRouter();
  const pathname = usePathname();

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname reruns the check after each page change, since the new page was drawn with the current language.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const current = await currentDashboardLocale().catch(() => locale);
      if (!cancelled && current !== locale) router.refresh();
    };
    void check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [locale, pathname, router]);

  return null;
}

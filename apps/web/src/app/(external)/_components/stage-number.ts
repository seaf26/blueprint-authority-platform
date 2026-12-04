import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export function formatStageNumber(value: number, locale: DashboardLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en", { minimumIntegerDigits: 2 }).format(value);
}

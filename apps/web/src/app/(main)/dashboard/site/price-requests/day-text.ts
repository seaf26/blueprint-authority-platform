import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate } from "@/lib/i18n/project-date";

/** A calendar day ("2027-01-10") in the reader's language, never moved by a time zone. */
export const dayText = (day: string, locale: DashboardLocale) => formatProjectDate(`${day}T12:00:00Z`, locale, "UTC");

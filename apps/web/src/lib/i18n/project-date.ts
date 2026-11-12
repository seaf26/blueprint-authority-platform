import type { DashboardLocale } from "./dashboard-locale";

const formatterLocale = (locale: DashboardLocale) => locale === "ar" ? "ar-EG" : "en-GB";

export function formatProjectDateTime(value: string, locale: DashboardLocale, timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(formatterLocale(locale), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(formatterLocale(locale), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date);
  }
}

export function formatProjectDate(value: string, locale: DashboardLocale, timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const effectiveTimeZone = /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : timeZone;
  try {
    return new Intl.DateTimeFormat(formatterLocale(locale), { dateStyle: "medium", timeZone: effectiveTimeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(formatterLocale(locale), { dateStyle: "medium", timeZone: "UTC" }).format(date);
  }
}

export function projectDateInputValue(timeZone: string, now = new Date()) {
  const options: Intl.DateTimeFormatOptions = {
    calendar: "iso8601",
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  };
  try {
    const parts = new Intl.DateTimeFormat("en-CA", options).formatToParts(now);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    const parts = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" }).formatToParts(now);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  }
}

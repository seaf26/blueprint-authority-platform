import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const tag = (locale: DashboardLocale) => (locale === "ar" ? "ar-EG" : "en");

/**
 * Fills {name} slots in a wording line. The public pages keep their own copy of this one-liner:
 * importing it from the dashboard wording file would send that whole dictionary (over 600 KB of
 * script) to every visitor of the website.
 */
export function interpolate(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

/** "04" in English, "٠٤" in Arabic. */
export function twoDigits(value: number, locale: DashboardLocale) {
  return new Intl.NumberFormat(tag(locale), { minimumIntegerDigits: 2 }).format(value);
}

export function formatCount(value: number, locale: DashboardLocale) {
  return new Intl.NumberFormat(tag(locale)).format(value);
}

/** Takes a share between 0 and 1. */
export function formatPercent(value: number, locale: DashboardLocale) {
  return new Intl.NumberFormat(tag(locale), { style: "percent" }).format(value);
}

export type PluralForms = Record<"one" | "two" | "few" | "many" | "other", string>;

/** "9 features" / "٩ مزايا" / "٥١ ميزة": picks the language's plural form for the number. */
export function formatPlural(value: number, forms: PluralForms, locale: DashboardLocale) {
  const category = new Intl.PluralRules(tag(locale)).select(value);
  const form = category === "zero" ? forms.other : forms[category];
  return form.replace("{count}", formatCount(value, locale));
}

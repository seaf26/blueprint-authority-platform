import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Owner request 20 Dec 2026: library and BOQ units are stored as typed (mostly Arabic, e.g. "م2"); the English page
 * shows them in English and the Arabic page in Arabic. Units not in this list show as typed.
 */
const UNITS: { ar: string; en: string; also: string[] }[] = [
  { ar: "م2", en: "m²", also: ["م٢", "m2", "m²", "sqm"] },
  { ar: "م3", en: "m³", also: ["م٣", "m3", "m³", "cum"] },
  { ar: "م.ط", en: "m", also: ["مط", "م ط", "m", "lm", "l.m"] },
  { ar: "عدد", en: "no.", also: ["no", "no.", "nr", "each"] },
  { ar: "مقطوعية", en: "lump sum", also: ["مقطوعيه", "ls", "l.s", "lump sum"] },
  { ar: "طن", en: "t", also: ["t", "ton", "tonne"] },
  { ar: "كجم", en: "kg", also: ["كيلو", "kg"] },
  { ar: "لتر", en: "L", also: ["l", "litre", "liter"] },
];

const BY_KEY = new Map<string, { ar: string; en: string }>();
for (const unit of UNITS)
  for (const key of [unit.ar, unit.en, ...unit.also]) BY_KEY.set(key.trim().toLowerCase(), unit);

export function unitLabel(unit: string | null | undefined, locale: DashboardLocale): string {
  const typed = (unit ?? "").trim();
  const known = BY_KEY.get(typed.toLowerCase());
  return known ? known[locale] : typed;
}

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { WorkItemsCopy } from "@/lib/i18n/work-items-copy";

import { csrfToken, type RateItem } from "./rates";

/** Spec 359: the company's Category → Subcategory tree, as the API sends it. */
export type WorkGroup = {
  id: string;
  starter: boolean;
  csiCode: string | null;
  nameAr: string | null;
  nameEn: string | null;
  notes: string | null;
  active: boolean;
  recordVersion: number;
};
export type WorkSubcategory = WorkGroup & { categoryId: string; itemCount: number };
export type WorkCategory = WorkGroup & { subcategories: WorkSubcategory[] };
export type WorkTree = { categories: WorkCategory[]; notGroupedCount: number; canEdit: boolean };

export type GroupedItemInput = {
  code: string;
  subcategoryId: string | null;
  nameAr: string | null;
  nameEn: string | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  unit: string;
  defaultQuantity: number | null;
  discipline: RateItem["discipline"];
  crew: string | null;
  outputPerDay: number | null;
  notes: string | null;
  parts: RateItem["parts"];
};

/** The viewer's language first, the other one when it is empty (language decision 10 Dec). */
export function inLanguage(
  locale: DashboardLocale,
  arabic: string | null | undefined,
  english: string | null | undefined,
): string {
  const first = locale === "ar" ? arabic : english;
  const second = locale === "ar" ? english : arabic;
  return first?.trim() ? first : (second ?? "");
}

/** The other language, only when it differs: shown small under the main one. */
export function otherLanguage(
  locale: DashboardLocale,
  arabic: string | null | undefined,
  english: string | null | undefined,
): string {
  const main = inLanguage(locale, arabic, english);
  const other = (locale === "ar" ? english : arabic) ?? "";
  return other && other !== main ? other : "";
}

/** "Concrete works / أعمال الخرسانة": tender section titles carry both names, like the old standard list. */
export function categoryTitle(category: { nameAr: string | null; nameEn: string | null }, max = 200): string {
  const names = [category.nameEn?.trim(), category.nameAr?.trim()].filter((name): name is string => Boolean(name));
  return [...new Set(names)].join(" / ").slice(0, max);
}

export function itemDescription(locale: DashboardLocale, item: RateItem): string {
  return inLanguage(locale, item.descriptionAr, item.descriptionEn) || item.description;
}

/** Whether a group or item matches the search text (codes, both names). */
export function matches(query: string, ...values: (string | null | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || values.some((value) => (value ?? "").toLowerCase().includes(needle));
}

const ERRORS: Record<string, keyof WorkItemsCopy> = {
  DUPLICATE_NAME: "duplicateName",
  IN_USE: "inUse",
};

/** One command through the same-origin routes. Errors the library already words come back as `fallback`. */
export async function sendWork<T>(
  path: string,
  method: "POST" | "PUT",
  body: unknown,
  copy: WorkItemsCopy,
  fallback: (code: string) => string,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as { code?: string; data?: T } | null;
    if (response.ok && payload?.data) return { ok: true, data: payload.data };
    const code = payload?.code ?? "";
    return { ok: false, error: ERRORS[code] ? (copy[ERRORS[code]] as string) : fallback(code) };
  } catch {
    return { ok: false, error: fallback("") };
  }
}

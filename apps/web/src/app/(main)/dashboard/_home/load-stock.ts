import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put, stockCopy } from "@/lib/i18n/stock-copy";
import { stockOverview } from "@/server/company-stock";

import type { HomeGroup } from "../role-home.mjs";

export type HomeStore = {
  readonly id: string;
  readonly name: string;
  readonly place: string | null;
  readonly href: string;
};

/**
 * Spec 366: the stores this person keeps, so the storekeeper opens theirs from Home, and every store with something
 * waiting on them. A company or role with no stores gets nothing.
 */
export async function loadStockHome(
  handle: string,
  locale: DashboardLocale,
): Promise<{ groups: HomeGroup[]; kept: HomeStore[] }> {
  const copy = stockCopy[locale];
  const overview = await stockOverview(handle);
  if (overview.status === "inaccessible") return { groups: [], kept: [] };
  if (overview.status !== "ready")
    return { groups: [{ id: "stock", title: copy.title, items: [], unavailable: true }], kept: [] };
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const stores = overview.data.stores.filter((store) => store.active);
  const page = (id: string) => `/dashboard/company/stock/${encodeURIComponent(id)}`;
  const waiting = stores.filter((store) => store.waitingOnMe > 0);
  return {
    groups:
      waiting.length > 0
        ? [
            {
              id: "stock",
              title: copy.title,
              items: waiting.map((store) => ({
                id: `stock:${store.id}`,
                title: store.name,
                context: put(copy.waiting, { count: numbers.format(store.waitingOnMe) }),
                href: page(store.id),
                status: "pending" as const,
                due: null,
              })),
            },
          ]
        : [],
    kept: stores
      .filter((store) => store.can.keep)
      .map((store) => ({
        id: store.id,
        name: store.name,
        place: store.kind === "main" ? copy.mainStore : oneLanguage(store.projectLabel, locale),
        href: page(store.id),
      })),
  };
}

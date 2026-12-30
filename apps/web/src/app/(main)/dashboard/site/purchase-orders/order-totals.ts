import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { percentText, vatShape } from "@/lib/purchasing/order-math.mjs";
import { type OrderVersion, purchaseOrdersCopy } from "@/lib/purchasing/purchase-orders";

/** The totals under an order: before tax, then VAT, or the words that no rate is set yet. */
export function totalRows(version: OrderVersion, currency: string, locale: DashboardLocale) {
  const copy = purchaseOrdersCopy[locale];
  const money = (minor: number) => formatMoneyMinor(minor, currency, locale);
  const rows: { key: string; label: string; value: string; strong?: boolean }[] = [
    {
      key: "delivery",
      label: copy.delivery,
      value: version.deliveryMinor === 0 ? copy.included : money(version.deliveryMinor),
    },
    { key: "total", label: copy.total, value: money(version.totalMinor), strong: true },
  ];
  const { materialsPercent, deliveryPercent, amountMinor, totalMinor } = version.vat;
  const shape = vatShape(version);
  if (shape === "not-set" || amountMinor === null || totalMinor === null)
    return [...rows, { key: "vat", label: copy.vat, value: copy.vatNotSet }];
  const label =
    shape === "one"
      ? interpolate(copy.vatOne, { rate: percentText(materialsPercent ?? "0", locale) })
      : interpolate(copy.vatTwo, {
          materials: percentText(materialsPercent ?? "0", locale),
          delivery: percentText(deliveryPercent ?? "0", locale),
        });
  return [
    ...rows,
    { key: "vat", label, value: money(amountMinor) },
    { key: "with-vat", label: copy.totalWithVat, value: money(totalMinor), strong: true },
  ];
}

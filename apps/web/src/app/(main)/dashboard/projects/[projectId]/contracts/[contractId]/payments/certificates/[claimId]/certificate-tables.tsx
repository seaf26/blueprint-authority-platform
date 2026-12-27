import { cn } from "cn";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { variationPaymentCopy } from "@/lib/i18n/variation-payment-copy";
import {
  amountOnly,
  type CertificateCalculation,
  certificateRows,
  percentText,
} from "@/lib/payment-certificate-rows.mjs";

type Props = { locale: DashboardLocale; calculation: CertificateCalculation };

/** One figure: in its column on a wide screen, beside its own label on a phone. */
function Figure({ label, strong, children }: { label: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <td
      className={cn(
        "flex items-baseline justify-between gap-4 py-0.5 tabular-nums sm:table-cell sm:py-2.5 sm:ps-4 sm:text-end sm:whitespace-nowrap",
        strong && "font-semibold",
      )}
    >
      <span className="text-muted-foreground text-xs font-normal sm:hidden">{label}</span>
      <bdi dir="ltr">{children}</bdi>
    </td>
  );
}

const BODY = "block sm:table-row-group";
const HEAD = "hidden sm:table-header-group";

/** How the amount is worked out: before, this certificate and to date (spec 363, section 4). */
export function CertificateAmounts({ locale, calculation }: Props) {
  const copy = paymentCertificateCopy[locale];
  const amount = (minor: number) => amountOnly(minor, calculation.currency, locale);
  return (
    <table className="block w-full text-sm sm:table">
      <thead className={HEAD}>
        <tr className="text-muted-foreground border-b text-xs">
          <th className="py-2 text-start font-medium">
            <bdi dir="ltr">{calculation.currency}</bdi>
          </th>
          {[copy.columns.before, copy.columns.current, copy.columns.toDate].map((label) => (
            <th key={label} className="py-2 ps-4 text-end font-medium">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className={BODY}>
        {certificateRows(calculation, locale, copy).map((row) => (
          <tr
            key={row.key}
            className={cn(
              "block border-b py-2.5 last:border-0 sm:table-row sm:py-0",
              row.kind === "subtotal" && "bg-muted/40 font-medium",
              row.kind === "total" && "border-t-2 border-t-foreground/60 font-semibold",
            )}
          >
            <th scope="row" className="block pb-1 text-start font-[inherit] sm:table-cell sm:py-2.5">
              <span className="block" dir="auto">
                {row.label}
              </span>
              {row.hint ? <span className="text-muted-foreground block text-xs font-normal">{row.hint}</span> : null}
            </th>
            <Figure label={copy.columns.before}>{amount(row.before)}</Figure>
            <Figure label={copy.columns.current} strong>
              {amount(row.current)}
            </Figure>
            <Figure label={copy.columns.toDate}>{amount(row.toDate)}</Figure>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The bill items behind the first line of the calculation. */
export function CertificateLines({ locale, calculation }: Props) {
  const copy = paymentCertificateCopy[locale];
  const amount = (minor: number) => amountOnly(minor, calculation.currency, locale);
  return (
    <table className="block w-full text-sm sm:table">
      <thead className={HEAD}>
        <tr className="text-muted-foreground border-b text-xs">
          <th className="py-2 text-start font-medium">{copy.item}</th>
          <th className="py-2 ps-4 text-end font-medium">{copy.rate}</th>
          {[copy.columns.before, copy.columns.current, copy.columns.toDate].map((label) => (
            <th key={label} className="py-2 ps-4 text-end font-medium">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className={BODY}>
        {calculation.lines.map((line) => (
          <tr key={line.work_item_id} className="block border-b py-2.5 last:border-0 sm:table-row sm:py-0">
            <th scope="row" className="block pb-1 text-start font-normal sm:table-cell sm:py-2.5">
              <span className="block font-medium" dir="auto">
                {oneLanguage(line.description, locale)}
              </span>
              <span className="text-muted-foreground block text-xs">
                <bdi dir="ltr">{line.item_code}</bdi>
              </span>
            </th>
            <Figure label={copy.rate}>{amount(line.unit_rate_minor)}</Figure>
            {(
              [
                [copy.columns.before, line.quantity_before, line.amount_before_minor],
                [copy.columns.current, line.quantity_this, line.amount_this_minor],
                [copy.columns.toDate, line.quantity_to_date, line.amount_to_date_minor],
              ] as const
            ).map(([label, quantity, minor], index) => (
              <Figure key={label} label={label} strong={index === 1}>
                <span className="block text-end">{amount(minor)}</span>
                <span className="text-muted-foreground block text-end text-xs font-normal">
                  {formatQuantity(quantity, locale)} {line.unit}
                </span>
              </Figure>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The approved variations behind the second line of the calculation. */
export function CertificateVariationLines({ locale, calculation }: Props) {
  const copy = paymentCertificateCopy[locale];
  const variation = variationPaymentCopy[locale];
  const amount = (minor: number) => amountOnly(minor, calculation.currency, locale);
  return (
    <table className="block w-full text-sm sm:table">
      <thead className={HEAD}>
        <tr className="text-muted-foreground border-b text-xs">
          <th className="py-2 text-start font-medium">{variation.work}</th>
          <th className="py-2 ps-4 text-end font-medium">{variation.value}</th>
          {[copy.columns.before, copy.columns.current, copy.columns.toDate].map((label) => (
            <th key={label} className="py-2 ps-4 text-end font-medium">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className={BODY}>
        {(calculation.variation_lines ?? []).map((line) => (
          <tr key={line.variation_order_id} className="block border-b py-2.5 last:border-0 sm:table-row sm:py-0">
            <th scope="row" className="block pb-1 text-start font-normal sm:table-cell sm:py-2.5">
              <span className="block font-medium" dir="auto">
                {oneLanguage(line.description, locale)}
              </span>
              <span className="text-muted-foreground block text-xs">
                <bdi dir="ltr">{line.item_code}</bdi>
              </span>
            </th>
            <Figure label={variation.value}>{amount(line.value_minor)}</Figure>
            <Figure label={copy.columns.before}>
              <span className="block text-end">{amount(line.amount_before_minor)}</span>
              <span className="text-muted-foreground block text-end text-xs font-normal">
                {percentText(line.basis_points_before, locale)} {variation.done}
              </span>
            </Figure>
            <Figure label={copy.columns.current} strong>
              {amount(line.amount_this_minor)}
            </Figure>
            <Figure label={copy.columns.toDate}>
              <span className="block text-end">{amount(line.amount_to_date_minor)}</span>
              <span className="text-muted-foreground block text-end text-xs font-normal">
                {percentText(line.basis_points_to_date, locale)} {variation.done}
              </span>
            </Figure>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

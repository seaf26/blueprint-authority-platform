import { cookies } from "next/headers";

import type { Metadata } from "next";

import { FormLetterheadFooter, type Letterhead, LetterheadBand, ownBand } from "@/components/print/letterhead";
import { PrintableSheet } from "@/components/site-forms/printable-sheet";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { isPurchaseOrderBoard, orderLabel, purchaseOrdersCopy } from "@/lib/purchasing/purchase-orders";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { siteFormsContext } from "@/server/site-forms";

import { dayText } from "../../price-requests/day-text";
import { totalRows } from "../order-totals";

type Query = Record<"projectId" | "contractId" | "orderId" | "version", string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${purchaseOrdersCopy[locale].paper.title} | Blueprint Authority` };
}

/**
 * The purchase order on A4 under the company's own letterhead (spec 382). The supplier reads it, so it names no BOQ
 * line, no contract, no other supplier and no approval inside the company. A version a Director has not approved says
 * so in large words and cannot be mistaken for the order.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { locale, projectId, contractId, handle } = await siteFormsContext(query);
  const all = purchaseOrdersCopy[locale];
  const copy = all.paper;
  const other = purchaseOrdersCopy[locale === "ar" ? "en" : "ar"].paper;
  const [result, profile] = await Promise.all([
    contractId ? onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/purchase-orders`) : null,
    onboardingSessionRequest(handle, "GET", "/api/v1/company/profile"),
  ]);
  const board = result?.status === "ok" && isPurchaseOrderBoard(result.data) ? result.data : null;
  const order = board?.orders.find((entry) => entry.id === query.orderId);
  const version = query.version === "sent" ? order?.sent : (order?.open ?? order?.sent);
  const company = profile.status === "ok" ? (profile.data as Letterhead) : null;
  const backHref = `/dashboard/site/purchase-orders?${new URLSearchParams({ projectId: projectId ?? "", contractId: contractId ?? "" })}`;
  if (!board || !order || !version || order.status === "cancelled")
    return (
      <PrintableSheet locale={locale} backHref={backHref} failed={copy.notFound}>
        {null}
      </PrintableSheet>
    );
  const changed = version.version > 1;
  const notFinal = version.state === "waiting-director" || version.state === "sent-back";
  // A sent order keeps the address its answers go to; before that it is the person who prints it.
  const answersTo = version.answersTo ?? board.answersTo;
  const wide = { gridColumn: "1 / -1" };
  const fields: { label: string; value: string; long?: boolean }[] = [
    { label: copy.number, value: `\u2066${orderLabel(order.number)}\u2069` },
    { label: copy.date, value: dayText(version.sentAt?.slice(0, 10) ?? board.today, locale) },
    { label: copy.supplier, value: order.supplierName },
    ...(changed ? [{ label: copy.version, value: quantityText(String(version.version), locale) }] : []),
    { label: all.deliverBy, value: dayText(version.deliverBy, locale) },
    ...(version.paymentDays === null
      ? []
      : [{ label: all.paymentDays, value: quantityText(String(version.paymentDays), locale) }]),
    { label: all.deliverTo, value: version.deliverTo, long: true },
    { label: copy.answersTo, value: `\u2066${answersTo}\u2069`, long: true },
  ];
  const money = (minor: number) => formatMoneyMinor(minor, order.currency, locale);
  return (
    <PrintableSheet locale={locale} backHref={backHref} failed={null}>
      <article className="form-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <LetterheadBand band={ownBand(company, locale === "ar" ? "right" : "left")} locale={locale} />
        <h1>{changed ? copy.changed : copy.title}</h1>
        <p className="form-subtitle">({changed ? other.changed : other.title})</p>
        {notFinal ? (
          <p style={{ border: "2px solid", padding: "3mm", marginBottom: "4mm", fontWeight: 700, textAlign: "center" }}>
            {copy.notFinal}
          </p>
        ) : null}
        <div className="form-fields">
          {fields.map((field) => (
            <div key={field.label} className="form-field" style={field.long ? wide : undefined}>
              <span>{field.label} :</span>
              <span dir="auto">{field.value}</span>
            </div>
          ))}
        </div>
        {changed ? <p style={{ marginBottom: "3mm" }}>{copy.replaces}</p> : null}
        <table>
          <thead>
            <tr>
              <th>{copy.index}</th>
              <th>{all.columns.material}</th>
              <th className="form-num">{all.columns.quantity}</th>
              <th>{all.columns.unitPrice}</th>
              <th>{all.columns.amount}</th>
            </tr>
          </thead>
          <tbody>
            {version.lines
              .filter((line) => Number(line.quantity) > 0)
              .map((line, index) => (
                <tr key={line.id}>
                  <td>{quantityText(String(index + 1), locale)}</td>
                  <td dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</td>
                  <td className="form-num">
                    <bdi>
                      {quantityText(line.quantity, locale)} {line.unit}
                    </bdi>
                  </td>
                  <td className="form-num">
                    <bdi>{money(line.unitPriceMinor)}</bdi>
                  </td>
                  <td className="form-num">
                    <bdi>{money(line.amountMinor)}</bdi>
                  </td>
                </tr>
              ))}
            {totalRows(version, order.currency, locale).map((row) => (
              <tr key={row.key} style={row.strong ? { fontWeight: 700 } : undefined}>
                <td colSpan={4}>{row.label}</td>
                <td className="form-num">
                  <bdi>{row.value}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {version.note ? (
          <p style={{ marginTop: "4mm", whiteSpace: "pre-line" }} dir="auto">
            {version.note}
          </p>
        ) : null}
        <div className="form-fields" style={{ marginTop: "8mm" }}>
          <div className="form-field" style={{ minHeight: "14mm", ...wide }}>
            <span>{copy.signature} :</span>
            <span />
          </div>
        </div>
        <FormLetterheadFooter party={company} locale={locale} />
      </article>
    </PrintableSheet>
  );
}

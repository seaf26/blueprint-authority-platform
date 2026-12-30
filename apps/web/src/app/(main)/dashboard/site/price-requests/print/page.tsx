import { cookies } from "next/headers";

import type { Metadata } from "next";

import { FormLetterheadFooter, type Letterhead, LetterheadBand, ownBand } from "@/components/print/letterhead";
import { PrintableSheet } from "@/components/site-forms/printable-sheet";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { quantityText } from "@/lib/purchasing/material-requests";
import { isPriceRequestBoard, priceRequestLabel, priceRequestsCopy } from "@/lib/purchasing/price-requests";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { siteFormsContext } from "@/server/site-forms";

import { dayText } from "../day-text";

type Query = Record<"projectId" | "contractId" | "priceRequestId", string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${priceRequestsCopy[locale].paper.title} | Blueprint Authority` };
}

/**
 * The price request on A4 under the company's own letterhead, for a supplier with no email (spec 364, part 4). It leaves
 * the prices blank and names no other supplier, no cost, no contract and no BOQ line.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { locale, projectId, contractId, handle } = await siteFormsContext(query);
  const copy = priceRequestsCopy[locale].paper;
  const other = priceRequestsCopy[locale === "ar" ? "en" : "ar"].paper;
  const [result, profile] = await Promise.all([
    contractId ? onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/price-requests`) : null,
    onboardingSessionRequest(handle, "GET", "/api/v1/company/profile"),
  ]);
  const board = result?.status === "ok" && isPriceRequestBoard(result.data) ? result.data : null;
  const request = board?.priceRequests.find((entry) => entry.id === query.priceRequestId);
  const company = profile.status === "ok" ? (profile.data as Letterhead) : null;
  const backHref = `/dashboard/site/price-requests?${new URLSearchParams({ projectId: projectId ?? "", contractId: contractId ?? "" })}`;
  if (!board || !request)
    return (
      <PrintableSheet locale={locale} backHref={backHref} failed={copy.notFound}>
        {null}
      </PrintableSheet>
    );
  // The address and the email take a whole line each: they are the longest.
  const wide = { gridColumn: "1 / -1" };
  const fields: [string, string][] = [
    [copy.number, `\u2066${priceRequestLabel(request.number)}\u2069`],
    [copy.date, dayText(board.today, locale)],
    [copy.supplier, ""],
    [copy.answerBy, dayText(request.answerBy, locale)],
    [copy.neededBy, dayText(request.neededBy, locale)],
    [copy.deliverTo, request.deliverTo],
    [copy.answersTo, `\u2066${request.answersTo}\u2069`],
  ];
  return (
    <PrintableSheet locale={locale} backHref={backHref} failed={null}>
      <article className="form-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <LetterheadBand band={ownBand(company, locale === "ar" ? "right" : "left")} locale={locale} />
        <h1>{copy.title}</h1>
        <p className="form-subtitle">({other.title})</p>
        <div className="form-fields">
          {fields.map(([label, value]) => (
            <div
              key={label}
              className="form-field"
              style={label === copy.deliverTo || label === copy.answersTo ? wide : undefined}
            >
              <span>{label} :</span>
              <span dir="auto">{value}</span>
            </div>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              <th>{copy.index}</th>
              <th>{copy.material}</th>
              <th className="form-num">{copy.quantity}</th>
              <th>{copy.unit}</th>
              <th style={{ width: "45mm" }}>
                {copy.unitPrice} ({request.currency})
              </th>
            </tr>
          </thead>
          <tbody>
            {request.lines.map((line, index) => (
              <tr key={line.id} style={{ height: "9mm" }}>
                <td>{quantityText(String(index + 1), locale)}</td>
                <td dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</td>
                <td className="form-num">{quantityText(line.quantity, locale)}</td>
                <td dir="auto">{line.unit}</td>
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        {request.message ? (
          <p style={{ marginTop: "4mm", whiteSpace: "pre-line" }} dir="auto">
            {request.message}
          </p>
        ) : null}
        <div className="form-fields" style={{ marginTop: "6mm" }}>
          {[`${copy.delivery} (${request.currency})`, copy.arrives, copy.valid, copy.payment, copy.signature].map(
            (label) => (
              <div
                key={label}
                className="form-field"
                style={{ minHeight: "9mm", ...(label === copy.signature ? wide : {}) }}
              >
                <span>{label} :</span>
                <span />
              </div>
            ),
          )}
        </div>
        <FormLetterheadFooter party={company} locale={locale} />
      </article>
    </PrintableSheet>
  );
}

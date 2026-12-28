import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import {
  type ContractLetterhead,
  FormLetterheadFooter,
  FormLetterheadHeader,
  letterheadName,
} from "@/components/print/letterhead";
import { PrintableSheet } from "@/components/site-forms/printable-sheet";
import { interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import { variationPaymentCopy } from "@/lib/i18n/variation-payment-copy";
import { formatProjectDate } from "@/lib/i18n/project-date";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { amountOnly, certificateRows, percentText } from "@/lib/payment-certificate-rows.mjs";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { paymentCertificate } from "@/server/payment-certificates";
import { projectTimeZone } from "@/server/project-time-zone";

type Props = { params: Promise<{ projectId: string; contractId: string; claimId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${paymentCertificateCopy[locale].title} | Blueprint Authority` };
}

/** The payment certificate on the companies' letterhead, with the same figures as the screen (spec 363, section 12). */
export default async function Page({ params }: Props) {
  const [{ projectId, contractId, claimId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const backHref = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/payments/certificates/${encodeURIComponent(claimId)}`;
  const failed = (text: string) => (
    <PrintableSheet locale={locale} backHref={backHref} failed={text}>
      {null}
    </PrintableSheet>
  );
  if (![projectId, contractId, claimId].every((value) => UUID.test(value))) {
    return failed(paymentCertificateCopy[locale].unavailableHint);
  }
  const [project, result, letterheadResult] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    paymentCertificate(handle, contractId, claimId),
    onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/letterhead`),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const copy = paymentCertificateCopy[locale];
  if (result.status !== "ready") return failed(copy.unavailableHint);
  const { certificate } = result.data;
  const calculation = certificate.calculation;
  if (!calculation) return failed(result.data.sees_amounts ? copy.notCertifiedHint : copy.noAmounts);

  const timeZone = await projectTimeZone(
    handle,
    projectId,
    project.status === "ready" ? project.project.settings.timezone : null,
  );
  const letterhead = letterheadResult.status === "ok" ? (letterheadResult.data as ContractLetterhead) : null;
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(calculation.certificate_number);
  const amount = (minor: number) => <bdi dir="ltr">{amountOnly(minor, calculation.currency, locale)}</bdi>;
  const money = (minor: number | null | undefined) => (
    <bdi dir="ltr">{formatMoneyMinor(minor ?? null, calculation.currency, locale)}</bdi>
  );
  const date = (value: string | null) => (value ? formatProjectDate(value, locale, timeZone) : "—");
  const approved = certificate.approved_at !== null;
  const differs = approved && (certificate.difference_minor ?? 0) !== 0;
  const projectName = letterhead?.project.label ?? (project.status === "ready" ? project.project.label : "—");
  const fields: [string, React.ReactNode][] = [
    [copy.paper.project, projectName],
    [
      copy.paper.contract,
      <bdi key="contract" dir="ltr">
        {contractId.slice(0, 8)}
      </bdi>,
    ],
    [copy.paper.contractor, letterheadName(letterhead?.contractor, locale) || "—"],
    [copy.paper.owner, letterheadName(letterhead?.owner, locale) || "—"],
    [copy.paper.certifiedOn, date(certificate.certified_at)],
    [copy.paper.approvedOn, date(certificate.approved_at)],
    [copy.paper.contractValue, money(calculation.contract_value_minor)],
    [copy.paper.dueOn, date(certificate.payment_due_date)],
  ];
  // The paper stays bilingual: one line per language, the reader's first, so the two never run into each other.
  const bothLanguages = (text: string) => [
    ...new Set([oneLanguage(text, locale), oneLanguage(text, locale === "ar" ? "en" : "ar")]),
  ];
  const columns = [copy.columns.before, copy.columns.current, copy.columns.toDate];

  return (
    <PrintableSheet locale={locale} backHref={backHref} failed={null}>
      <article className="form-sheet certificate-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <FormLetterheadHeader letterhead={letterhead} locale={locale} />
        <h1>{interpolate(copy.numbered, { number })}</h1>
        {approved ? null : <p className="form-subtitle">{copy.paper.draft}</p>}
        <div className="form-fields">
          {fields.map(([label, value]) => (
            <div key={label} className="form-field">
              <span>{label}:</span>
              <span dir="auto">{value}</span>
            </div>
          ))}
        </div>
        <table>
          <caption className="form-block-title">{copy.calcTitle}</caption>
          <thead>
            <tr>
              <th>{interpolate(copy.paper.currencyNote, { currency: calculation.currency ?? "—" })}</th>
              {columns.map((label) => (
                <th key={label} className="form-amount">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {certificateRows(calculation, locale, copy).map((row) => (
              <tr key={row.key} className={row.kind === "line" ? undefined : "form-total-row"}>
                <td>
                  <span dir="auto">{row.label}</span>
                  {row.hint ? <small> ({row.hint})</small> : null}
                </td>
                <td className="form-amount">{amount(row.before)}</td>
                <td className="form-amount">{amount(row.current)}</td>
                <td className="form-amount">{amount(row.toDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {calculation.starting_figures ? (
          <table>
            <caption className="form-block-title">{paymentRuleChangeCopy[locale].figuresTitle}</caption>
            <tbody>
              {(
                [
                  [paymentRuleChangeCopy[locale].work, calculation.starting_figures.work_minor],
                  [paymentRuleChangeCopy[locale].advancePaid, calculation.starting_figures.advance_paid_minor],
                  [paymentRuleChangeCopy[locale].recovered, calculation.starting_figures.advance_recovered_minor],
                  [paymentRuleChangeCopy[locale].held, calculation.starting_figures.retention_held_minor],
                ] as const
              ).map(([label, minor]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td className="form-amount">{amount(minor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {differs ? (
          <div className="form-block form-block-start certificate-difference">
            <p>
              <strong>{copy.approved}:</strong> {money(certificate.approved_minor)} · {copy.calculated}:{" "}
              {money(certificate.calculated_minor)} · {copy.difference}:{" "}
              {money(Math.abs(certificate.difference_minor ?? 0))}
            </p>
            {certificate.reason ? (
              <p>
                <strong>{copy.reason}:</strong> <span dir="auto">{certificate.reason}</span>
              </p>
            ) : null}
          </div>
        ) : null}
        {calculation.lines.length > 0 ? (
          <table>
            <caption className="form-block-title">{copy.linesTitle}</caption>
            <thead>
              <tr>
                <th>{copy.item}</th>
                <th className="form-amount">{copy.rate}</th>
                {columns.map((label) => (
                  <th key={label} className="form-amount">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calculation.lines.map((line) => (
                <tr key={line.work_item_id}>
                  <td>
                    <bdi dir="ltr">{line.item_code}</bdi>
                    {bothLanguages(line.description).map((text) => (
                      <div key={text}>
                        <bdi>{text}</bdi>
                      </div>
                    ))}
                  </td>
                  <td className="form-amount">{amount(line.unit_rate_minor)}</td>
                  {(
                    [
                      [line.quantity_before, line.amount_before_minor],
                      [line.quantity_this, line.amount_this_minor],
                      [line.quantity_to_date, line.amount_to_date_minor],
                    ] as const
                  ).map(([quantity, minor], index) => (
                    <td key={columns[index]} className="form-amount">
                      {amount(minor)}
                      <small>
                        <bdi dir="ltr">
                          {formatQuantity(quantity, locale)} {line.unit}
                        </bdi>
                      </small>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {calculation.variation_lines?.length ? (
          <table>
            <caption className="form-block-title">{variationPaymentCopy[locale].linesTitle}</caption>
            <thead>
              <tr>
                <th>{variationPaymentCopy[locale].work}</th>
                <th className="form-amount">{variationPaymentCopy[locale].value}</th>
                {columns.map((label) => (
                  <th key={label} className="form-amount">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calculation.variation_lines.map((line) => (
                <tr key={line.variation_order_id}>
                  <td>
                    <bdi dir="ltr">{line.item_code}</bdi>
                    {bothLanguages(line.description).map((text) => (
                      <div key={text}>
                        <bdi>{text}</bdi>
                      </div>
                    ))}
                  </td>
                  <td className="form-amount">{amount(line.value_minor)}</td>
                  <td className="form-amount">
                    {amount(line.amount_before_minor)}
                    <small>{percentText(line.basis_points_before, locale)}</small>
                  </td>
                  <td className="form-amount">{amount(line.amount_this_minor)}</td>
                  <td className="form-amount">
                    {amount(line.amount_to_date_minor)}
                    <small>{percentText(line.basis_points_to_date, locale)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <div className="form-signatures form-signatures-auto">
          {copy.paper.signatures.map((who) => (
            <div key={who}>
              {who}
              <span />
            </div>
          ))}
        </div>
        <FormLetterheadFooter party={letterhead?.owner} locale={locale} />
      </article>
    </PrintableSheet>
  );
}

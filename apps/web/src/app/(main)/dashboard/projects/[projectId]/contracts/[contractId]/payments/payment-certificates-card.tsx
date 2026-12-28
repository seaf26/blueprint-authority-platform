import Link from "next/link";

import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import { formatProjectDate } from "@/lib/i18n/project-date";
import { variationPaymentCopy } from "@/lib/i18n/variation-payment-copy";
import { percentText, stageBadge } from "@/lib/payment-certificate-rows.mjs";
import type { PaymentCertificates } from "@/server/payment-certificates";

/** Every certificate and where it is now; amounts only for the roles that may see them (spec 363, section 10). */
export function PaymentCertificatesCard({
  locale,
  timeZone,
  contractPath,
  data,
}: {
  locale: DashboardLocale;
  timeZone: string;
  contractPath: string;
  /** Null when the list could not be loaded. */
  data: PaymentCertificates | null;
}) {
  const copy = paymentCertificateCopy[locale];
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const money = (minor: number | null | undefined) => formatMoneyMinor(minor ?? null, data?.currency ?? null, locale);
  const date = (value: string) => formatProjectDate(value, locale, timeZone);
  const unsettled = data?.unsettled_minor ?? 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.listTitle}</CardTitle>
        <CardDescription>{data ? copy.listDescription : copy.listFailed}</CardDescription>
        {data && !data.sees_amounts ? <CardDescription>{copy.noAmounts}</CardDescription> : null}
        {data?.has_payment_rules ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`${contractPath}/payments/advance`}>{contractPaymentCopy[locale].link}</Link>
            </Button>
            {data.sees_amounts ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`${contractPath}/payments/rules`}>{paymentRuleChangeCopy[locale].link}</Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardHeader>
      {data ? (
        <CardContent className="space-y-4 text-sm">
          {unsettled !== 0 ? (
            <div className="space-y-1 rounded-md border p-4">
              <p className="font-medium">
                {interpolate(unsettled > 0 ? copy.unsettled : copy.unsettledOver, {
                  amount: money(Math.abs(unsettled)),
                })}
              </p>
              <p className="text-muted-foreground max-w-3xl leading-6">{copy.unsettledHint}</p>
            </div>
          ) : null}
          {data.items.length === 0 ? <p className="text-muted-foreground">{copy.listEmpty}</p> : null}
          {data.items.length > 0 ? (
            <ul className="divide-y">
              {data.items.map((item) => (
                <li
                  key={item.claim_id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-1.5">
                    <Link
                      href={`${contractPath}/payments/certificates/${encodeURIComponent(item.claim_id)}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {item.certificate_number !== null ? (
                        interpolate(copy.numbered, { number: number.format(item.certificate_number) })
                      ) : (
                        <>
                          {copy.claim} <bdi dir="ltr">{item.claim_id.slice(0, 8)}</bdi>
                        </>
                      )}
                    </Link>
                    {item.variation ? (
                      <p className="text-xs">
                        {variationPaymentCopy[locale].work} <bdi dir="ltr">{item.variation.item_code}</bdi> ·{" "}
                        {percentText(
                          item.variation.certified_basis_points ?? item.variation.claimed_basis_points,
                          locale,
                        )}{" "}
                        {variationPaymentCopy[locale].done}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground text-xs">
                      {item.submitted_at ? interpolate(copy.submitted, { date: date(item.submitted_at) }) : null}
                      {item.payment_due_date && item.stage !== "paid"
                        ? ` · ${interpolate(copy.due, { date: date(item.payment_due_date) })}`
                        : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    {typeof item.approved_minor === "number" && item.stage !== "nothing-to-pay" ? (
                      <p className="tabular-nums sm:text-end">
                        <span className="text-muted-foreground text-xs">{copy.approvedAmount}</span>{" "}
                        <bdi dir="ltr" className="font-medium">
                          {money(item.approved_minor)}
                        </bdi>
                        {item.stage === "part-paid" ? (
                          <span className="block text-xs">
                            <span className="text-muted-foreground">{copy.paidAmount}</span>{" "}
                            <bdi dir="ltr">{money(item.paid_minor)}</bdi>
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                    <StatusBadge locale={locale} status={stageBadge(item.stage)}>
                      {copy.stages[item.stage]}
                    </StatusBadge>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}

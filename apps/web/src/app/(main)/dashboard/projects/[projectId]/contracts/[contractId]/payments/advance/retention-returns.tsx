import Link from "next/link";

import { StatusBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { advanceBadge, type ContractPayments, percent, type RetentionMissing } from "@/lib/contract-payments.mjs";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { formatProjectDate } from "@/lib/i18n/project-date";

import { ApproveRetention } from "./contract-payment-forms";
import { DueLines } from "./money-lines";
import { PaymentBlock } from "./payment-block";

/** The two payments that give the retention back, and what each one still waits for (spec 363, section 6). */
export function RetentionReturns({
  locale,
  timeZone,
  contractId,
  currency,
  retention,
  releaseBasisPoints,
  completionHref,
}: {
  locale: DashboardLocale;
  timeZone: string;
  contractId: string;
  currency: string | null;
  retention: NonNullable<ContractPayments["retention"]>;
  /** Null for a reader who does not see amounts. */
  releaseBasisPoints: number | null;
  completionHref: string;
}) {
  const copy = contractPaymentCopy[locale];
  const parts = (["completion", "rest"] as const).filter((name) => retention[name].status !== "not-needed");
  if (parts.length === 0) return null;
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const date = (value: string | null) => (value ? formatProjectDate(value, locale, timeZone) : "");
  const missing = (reason: RetentionMissing) =>
    interpolate(copy.missing[reason], {
      date: date(reason === "completion-date" ? retention.completed_on : retention.period_ends_on),
      number: number.format(retention.open_defects),
    });
  const hint = (name: "completion" | "rest") => {
    if (name === "rest") return copy.returnPartHints.rest;
    if (releaseBasisPoints === null) return null;
    return interpolate(copy.returnPartHints.completion, { release: percent(releaseBasisPoints, locale) });
  };

  return (
    <Card id="retention" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{copy.returnTitle}</CardTitle>
        <CardDescription>{copy.returnHint}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {parts.map((name) => {
          const part = retention[name];
          const status = part.status;
          return (
            <section key={name} className="space-y-3 not-first:border-t not-first:pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-medium">{copy.returnParts[name]}</h3>
                <StatusBadge locale={locale} status={advanceBadge(status)}>
                  {status === "with-rest" || status === "blocked" || status === "nothing-held"
                    ? copy.returnStatuses[status]
                    : copy.statuses[status]}
                </StatusBadge>
              </div>
              {part.payment || status === "with-rest" || hint(name) === null ? null : (
                <p className="text-muted-foreground text-sm">{hint(name)}</p>
              )}
              {part.missing.length > 0 ? (
                <div className="space-y-2 text-sm">
                  <p className="font-medium">{copy.returnMissing}</p>
                  <ul className="list-disc space-y-1 ps-5">
                    {part.missing.map((reason) => (
                      <li key={reason}>{missing(reason)}</li>
                    ))}
                  </ul>
                  <Link href={completionHref} className="inline-block text-primary underline underline-offset-4">
                    {copy.openCompletion}
                  </Link>
                </div>
              ) : null}
              {part.due ? (
                <DueLines
                  locale={locale}
                  due={part.due}
                  money={(minor) => formatMoneyMinor(minor, currency, locale)}
                  label={copy.retention}
                />
              ) : null}
              {status === "waiting-approval" ? (
                part.can_approve && part.due && currency ? (
                  <ApproveRetention
                    key={part.due.to_pay_minor}
                    locale={locale}
                    contractId={contractId}
                    part={name}
                    toPayMinor={part.due.to_pay_minor}
                    currency={currency}
                  />
                ) : (
                  <p className="text-muted-foreground text-sm">{copy.waitingApproval}</p>
                )
              ) : null}
              {part.payment ? (
                <PaymentBlock
                  locale={locale}
                  timeZone={timeZone}
                  contractId={contractId}
                  currency={currency}
                  payment={part.payment}
                />
              ) : null}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}

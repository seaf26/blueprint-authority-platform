import type { ReactNode } from "react";

import { cn } from "cn";

import { StatStrip } from "@/components/app/stat-strip";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";

import { ExportCsvButton } from "../../../design/export-csv-button";
import type { PaymentFigures } from "./payment-figures.mjs";

/** Payment ledger state mapped onto the shared status vocabulary. */
function ledgerStatus(status: string, overdue: boolean): StatusKey {
  if (status === "Paid") return "approved";
  if (overdue) return "overdue";
  return status === "PartiallyPaid" ? "in-review" : "pending";
}

const STEPS = ["claim", "qs", "re", "owner", "paid"] as const;

/** Stitch's W-06 payments ledger for the Owner side, built from approved certificates and the Owner approval queue. */
export function PaymentsOverview({
  locale,
  timeZone,
  projectId,
  contractId,
  figures,
  terms,
  withRules = false,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  contractId: string;
  figures: PaymentFigures;
  terms: { currency: string | null; retentionBasisPoints: number; paymentPeriodDays: number | null } | null;
  /** The contract has signed payment rules (spec 363): its certificates have their own list and pages. */
  withRules?: boolean;
}) {
  const copy = dashboardMessages[locale].workspace.paymentsOverview;
  const count = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const percent = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const money = (minor: number | null, currency: string | null = figures.currency) => (
    <bdi dir="ltr">{formatMoneyMinor(minor, currency, locale)}</bdi>
  );
  const date = (value: string | null) => (value ? formatProjectDate(value, locale, timeZone) : "—");

  // Long money figures shrink to their card instead of running into the next one.
  const fitted = (value: ReactNode) => (
    <span className="@container block">
      <span className="block text-[clamp(1rem,10cqw,2.25rem)]">{value}</span>
    </span>
  );

  return (
    <>
      {terms ? (
        <p className="text-muted-foreground -mt-3 text-sm">
          {interpolate(copy.scope, {
            ref: contractId.slice(0, 8),
            currency: terms.currency ?? copy.notSet,
            retention: percent.format(terms.retentionBasisPoints / 10000),
            period:
              terms.paymentPeriodDays === null
                ? copy.notSet
                : interpolate(copy.periodDays, { days: count.format(terms.paymentPeriodDays) }),
          })}
        </p>
      ) : null}

      <section aria-label={copy.rulesLabel} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(withRules ? copy.rules.map((rule, index) => (index === 2 ? copy.signedRule : rule)) : copy.rules).map(
          (rule, index) => (
            <div key={rule.title} className="space-y-1.5 rounded-md border p-4">
              <p className="text-muted-foreground text-xs font-medium">
                {interpolate(copy.ruleNumber, { number: count.format(index + 1) })}
              </p>
              <p className="text-sm font-medium">{rule.title}</p>
              <p className="text-muted-foreground text-xs leading-5">{rule.body}</p>
            </div>
          ),
        )}
      </section>

      <StatStrip
        label={copy.statsLabel}
        tiles={[
          {
            id: "waiting",
            label: copy.statWaiting,
            value: count.format(figures.counts.waiting),
            note:
              figures.counts.waiting > 0 ? (
                <>
                  {copy.statWaitingNote} {money(figures.waitingNetMinor)}
                </>
              ) : (
                copy.statWaitingNone
              ),
          },
          {
            id: "paid",
            label: copy.statPaid,
            value: fitted(money(figures.paidMinor)),
            note: interpolate(copy.statPaidNote, { count: count.format(figures.counts.paid) }),
          },
          {
            id: "balance",
            label: copy.statBalance,
            value: fitted(money(figures.balanceMinor)),
            note: interpolate(copy.statBalanceNote, { count: count.format(figures.overdueCount) }),
          },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>{copy.pathTitle}</CardTitle>
          <CardDescription className="max-w-3xl leading-6">{copy.pathDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((step, index) => (
              <li key={step} className="space-y-1.5 rounded-md border p-3">
                <p className="text-muted-foreground text-xs">
                  {interpolate(copy.stepNumber, { number: count.format(index + 1) })}
                </p>
                <p className="text-sm font-medium">{copy.steps[step].title}</p>
                <p className="text-muted-foreground text-xs leading-5">
                  {withRules && step === "owner" ? copy.ownerStepWithRules : copy.steps[step].body}
                </p>
                {step === "owner" ? (
                  <p className="text-xs font-medium">
                    {interpolate(copy.stepWaiting, { count: count.format(figures.counts.waiting) })}
                  </p>
                ) : null}
                {step === "paid" ? (
                  <p className="text-xs font-medium">
                    {interpolate(copy.stepPaid, {
                      unpaid: count.format(figures.counts.unpaid),
                      partly: count.format(figures.counts.partlyPaid),
                      paid: count.format(figures.counts.paid),
                    })}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {figures.waiting.length > 0 && !withRules ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.waitingTitle}</CardTitle>
            <CardDescription>{copy.waitingDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs">
                    <th className="py-2 pe-4 text-start font-medium">{copy.waitingColumns.claim}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.waitingColumns.certified}</th>
                    <th className="py-2 pe-4 text-end font-medium">{copy.waitingColumns.gross}</th>
                    <th className="py-2 pe-4 text-end font-medium">{copy.waitingColumns.retention}</th>
                    <th className="py-2 pe-4 text-end font-medium">{copy.waitingColumns.net}</th>
                    <th className="py-2 text-start font-medium">{copy.waitingColumns.due}</th>
                  </tr>
                </thead>
                <tbody>
                  {figures.waiting.map((row) => (
                    <tr key={row.claimId} className="border-b last:border-0">
                      <td className="py-2.5 pe-4 font-mono text-xs" dir="ltr">
                        {row.claimId.slice(0, 8)}
                      </td>
                      <td className="py-2.5 pe-4 whitespace-nowrap">
                        {formatProjectDateTime(row.reCertifiedAt, locale, timeZone)}
                      </td>
                      <td className="py-2.5 pe-4 text-end whitespace-nowrap tabular-nums">
                        {money(row.grossMinor, row.currency)}
                      </td>
                      <td className="py-2.5 pe-4 text-end whitespace-nowrap tabular-nums">
                        {money(row.retentionMinor, row.currency)}
                      </td>
                      <td className="py-2.5 pe-4 text-end font-medium whitespace-nowrap tabular-nums">
                        {money(row.netMinor, row.currency)}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">{date(row.dueDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>{withRules ? copy.ledgerTitleWithRules : copy.ledgerTitle}</CardTitle>
            <CardDescription>{copy.ledgerDescription}</CardDescription>
            <CardDescription>{copy.accountingHint}</CardDescription>
          </div>
          {/* Owner decision 2026-12-06: whoever sees this ledger may download it; the download is logged. */}
          <div className="flex flex-wrap gap-3">
            <ExportCsvButton
              locale={locale}
              projectId={projectId}
              list="payment-ledger"
              endpoint={`/api/projects/${encodeURIComponent(projectId)}/exports/payment-ledger?contract=${encodeURIComponent(contractId)}`}
            />
            {/* Gap plan step 1 (9 Dec 2026): the same certificates and their verified payments, one dated row each. */}
            <ExportCsvButton
              locale={locale}
              projectId={projectId}
              list="payment-accounting"
              label={copy.accountingDownload}
              endpoint={`/api/projects/${encodeURIComponent(projectId)}/exports/payment-accounting?contract=${encodeURIComponent(contractId)}`}
            />
          </div>
        </CardHeader>
        <CardContent>
          {figures.rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.ledgerEmpty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs">
                    <th className="py-2 pe-4 text-start font-medium">{copy.ledgerColumns.ipc}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.ledgerColumns.approved}</th>
                    <th className="py-2 pe-4 text-end font-medium">{copy.ledgerColumns.amount}</th>
                    <th className="py-2 pe-4 text-end font-medium">{copy.ledgerColumns.paid}</th>
                    <th className="py-2 pe-4 text-end font-medium">{copy.ledgerColumns.balance}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.ledgerColumns.due}</th>
                    <th className="py-2 text-start font-medium">{copy.ledgerColumns.status}</th>
                  </tr>
                </thead>
                <tbody>
                  {figures.rows.map((row) => (
                    <tr key={row.ipcId} className="border-b last:border-0">
                      <td className="py-2.5 pe-4">
                        <a
                          className="font-mono text-xs font-medium underline-offset-4 hover:underline"
                          dir="ltr"
                          href={`#ipc-payment-${row.ipcId}`}
                        >
                          {row.ipcId.slice(0, 8)}
                        </a>
                      </td>
                      <td className="py-2.5 pe-4 whitespace-nowrap">
                        {formatProjectDateTime(row.issuedAt, locale, timeZone)}
                      </td>
                      <td className="py-2.5 pe-4 text-end whitespace-nowrap tabular-nums">
                        {money(row.approvedMinor, row.currency)}
                      </td>
                      <td className="py-2.5 pe-4 text-end whitespace-nowrap tabular-nums">
                        {money(row.paidMinor, row.currency)}
                      </td>
                      <td className="py-2.5 pe-4 text-end whitespace-nowrap tabular-nums">
                        {money(row.balanceMinor, row.currency)}
                      </td>
                      <td className={cn("py-2.5 pe-4 whitespace-nowrap", row.overdue && "font-semibold")}>
                        {date(row.dueDate)}
                        {row.overdue ? <> · {copy.overdue}</> : null}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        <StatusBadge locale={locale} status={ledgerStatus(row.status, row.overdue)}>
                          {copy.statuses[row.status]}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

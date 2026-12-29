import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { advanceBadge, percent } from "@/lib/contract-payments.mjs";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { contractPayments } from "@/server/contract-payments";
import { projectTimeZone } from "@/server/project-time-zone";

import { PaymentHistoryHashResolver } from "../payment-history-hash-resolver";
import { ApproveAdvance, SettleForm } from "./contract-payment-forms";
import { DueLines, Line } from "./money-lines";
import { PaymentBlock } from "./payment-block";
import { RetentionReturns } from "./retention-returns";

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  return { title: `${contractPaymentCopy[locale].title} | Blueprint Authority` };
}

/** The advance, its recovery, the retention held and what certificates left unsettled (spec 363, sections 6, 9, 12). */
export default async function Page({ params }: Props) {
  const [{ projectId, contractId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (![projectId, contractId].every((value) => UUID.test(value))) return <Unavailable locale={locale} />;
  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    contractPayments(handle, contractId),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  if (result.status !== "ready") return <Unavailable locale={locale} />;
  const timeZone = await projectTimeZone(
    handle,
    projectId,
    project.status === "ready" ? project.project.settings.timezone : null,
  );

  const copy = contractPaymentCopy[locale];
  const { data } = result;
  const { advance, position, settlements = [] } = data;
  const currency = data.currency ?? advance?.due?.currency ?? null;
  const money = (minor: number) => formatMoneyMinor(minor, currency, locale);
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const unsettled = data.unsettled_minor ?? 0;
  const contractPath = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;
  const due = advance?.due ?? null;
  const followsAdvance = advance !== undefined && !["not-needed", "paid-before"].includes(advance.status);
  const rulesLink = (
    <Link href={`${contractPath}/payments/rules`} className="text-primary underline underline-offset-4">
      {paymentRuleChangeCopy[locale].link}
    </Link>
  );

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={[
          {
            label:
              project.status === "ready" ? (
                <bdi dir="auto">{project.project.label}</bdi>
              ) : (
                dashboardMessages[locale].workspace.projectOverview.title
              ),
            href: `/dashboard/projects/${encodeURIComponent(projectId)}`,
          },
          { label: `${copy.contract} ${contractId.slice(0, 8)}`, href: contractPath },
          { label: copy.payments, href: `${contractPath}/payments` },
          { label: copy.title },
        ]}
        title={copy.title}
        description={data.sees_amounts ? copy.description : copy.noAmounts}
      />
      {!data.has_payment_rules || !advance ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.noRules}</CardTitle>
            <CardDescription>
              {copy.noRulesHint} {rulesLink}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle>{copy.advanceTitle}</CardTitle>
                  <StatusBadge locale={locale} status={advanceBadge(advance.status)}>
                    {copy.statuses[advance.status]}
                  </StatusBadge>
                </div>
                {followsAdvance && advance.status !== "paid" ? (
                  <CardDescription>{copy.blocksCertificates}</CardDescription>
                ) : null}
              </CardHeader>
              {followsAdvance ? (
                <CardContent className="space-y-5">
                  {due && position ? (
                    <DueLines
                      locale={locale}
                      due={due}
                      money={money}
                      label={copy.dueAdvance}
                      hint={interpolate(copy.dueAdvanceOf, {
                        rate: percent(position.advance_basis_points, locale),
                        value: money(position.contract_value_minor),
                      })}
                    />
                  ) : null}
                  {advance.status === "waiting-approval" ? (
                    advance.can_approve && due && currency ? (
                      <ApproveAdvance
                        key={due.to_pay_minor}
                        locale={locale}
                        contractId={contractId}
                        toPayMinor={due.to_pay_minor}
                        currency={currency}
                      />
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        {data.contract_active ? copy.waitingApproval : copy.notSigned}
                      </p>
                    )
                  ) : null}
                  {advance.payment ? (
                    <PaymentBlock
                      locale={locale}
                      timeZone={timeZone}
                      contractId={contractId}
                      currency={currency}
                      payment={advance.payment}
                    />
                  ) : null}
                </CardContent>
              ) : null}
            </Card>
            {data.retention ? (
              <RetentionReturns
                locale={locale}
                timeZone={timeZone}
                contractId={contractId}
                currency={currency}
                retention={data.retention}
                releaseBasisPoints={position?.completion_release_basis_points ?? null}
                completionHref={`${contractPath}/completion`}
              />
            ) : null}
            {unsettled > 0 || settlements.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>{copy.unsettledTitle}</CardTitle>
                  <CardDescription>{copy.unsettledHint}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {data.sees_amounts ? (
                    <p className="text-sm">
                      {copy.unsettled}:{" "}
                      <bdi dir="ltr" className="font-semibold text-base tabular-nums">
                        {money(Math.max(0, unsettled))}
                      </bdi>
                    </p>
                  ) : null}
                  {data.can_settle && currency ? (
                    <SettleForm
                      key={unsettled}
                      locale={locale}
                      contractId={contractId}
                      unsettledMinor={unsettled}
                      currency={currency}
                    />
                  ) : null}
                  {settlements.map((settlement, index) => (
                    <section key={settlement.id} className="space-y-3 border-t pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-medium">
                          {copy.settlement} {number.format(index + 1)}
                        </h3>
                        <StatusBadge locale={locale} status={advanceBadge(settlement.status)}>
                          {copy.statuses[settlement.status]}
                        </StatusBadge>
                      </div>
                      <PaymentBlock
                        locale={locale}
                        timeZone={timeZone}
                        contractId={contractId}
                        currency={currency}
                        payment={settlement}
                      />
                    </section>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </div>
          <PaymentHistoryHashResolver />
          {position ? (
            <aside className="flex flex-col gap-6">
              {position.advance_basis_points > 0 || position.advance_paid_minor > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{copy.recovery}</CardTitle>
                    {position.recovery_basis_points > 0 ? (
                      <CardDescription>
                        {interpolate(copy.recoveryHint, { rate: percent(position.recovery_basis_points, locale) })}
                      </CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    <dl className="divide-y text-sm">
                      <Line label={copy.advancePaid}>{money(position.advance_paid_minor)}</Line>
                      <Line label={copy.recovered}>{money(position.recovered_minor)}</Line>
                      <Line label={copy.leftToRecover} strong>
                        {money(position.left_to_recover_minor)}
                      </Line>
                    </dl>
                  </CardContent>
                </Card>
              ) : null}
              <Card>
                <CardHeader>
                  <CardTitle>{copy.retention}</CardTitle>
                  <CardDescription>
                    {interpolate(copy.retentionHint, {
                      rate: percent(position.retention_basis_points, locale),
                      release: percent(position.completion_release_basis_points, locale),
                    })}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="divide-y text-sm">
                    <Line label={copy.held} strong>
                      {money(position.retention_held_minor)}
                    </Line>
                    {position.retention_returned_minor > 0 ? (
                      <Line label={copy.returned}>{money(position.retention_returned_minor)}</Line>
                    ) : null}
                    <Line label={copy.limit}>
                      {position.retention_limit_minor === null ? copy.noLimit : money(position.retention_limit_minor)}
                    </Line>
                  </dl>
                </CardContent>
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </PageFrame>
  );
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = contractPaymentCopy[locale];
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailable}</CardTitle>
        <CardDescription>{copy.unavailableHint}</CardDescription>
      </CardHeader>
    </Card>
  );
}

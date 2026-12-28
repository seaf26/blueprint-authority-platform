import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { shareMinor } from "@/lib/certificate-money.mjs";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import { formatProjectDate } from "@/lib/i18n/project-date";
import { variationPaymentCopy } from "@/lib/i18n/variation-payment-copy";
import { stageBadge, stepsDone } from "@/lib/payment-certificate-rows.mjs";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { paymentCertificate } from "@/server/payment-certificates";
import { projectTimeZone } from "@/server/project-time-zone";

import { StartingFiguresList } from "../../rules/starting-figures";
import { VariationSendBack } from "../../variation-work";
import { CertificateApproval } from "./certificate-approval";
import { CertificateAmounts, CertificateLines, CertificateVariationLines } from "./certificate-tables";

type Props = { params: Promise<{ projectId: string; contractId: string; claimId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  return { title: `${paymentCertificateCopy[locale].title} | Blueprint Authority` };
}

/** One payment certificate: how its amount is worked out, where it is now, and the owner's approval (spec 363, part 2). */
export default async function Page({ params }: Props) {
  const [{ projectId, contractId, claimId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (![projectId, contractId, claimId].every((value) => UUID.test(value))) return <Unavailable locale={locale} />;
  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    paymentCertificate(handle, contractId, claimId),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  if (result.status !== "ready") return <Unavailable locale={locale} />;
  const timeZone = await projectTimeZone(
    handle,
    projectId,
    project.status === "ready" ? project.project.settings.timezone : null,
  );

  const copy = paymentCertificateCopy[locale];
  const { certificate, sees_amounts: seesAmounts, has_payment_rules: hasRules } = result.data;
  const { calculation, stage } = certificate;
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const currency = calculation?.currency ?? result.data.currency ?? null;
  const money = (minor: number | null | undefined) => formatMoneyMinor(minor ?? null, currency, locale);
  const date = (value: string) => formatProjectDate(value, locale, timeZone);
  const contractPath = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;
  const title =
    certificate.certificate_number !== null
      ? interpolate(copy.numbered, { number: number.format(certificate.certificate_number) })
      : calculation && stage === "with-owner"
        ? interpolate(copy.nextNumber, { number: number.format(calculation.certificate_number) })
        : copy.title;
  const done = stepsDone(stage);
  const approved = certificate.approved_at !== null;
  const differs = approved && typeof certificate.difference_minor === "number" && certificate.difference_minor !== 0;
  const blocked = stage === "with-owner" ? (calculation?.blocked_reason ?? null) : null;
  const variation = certificate.variation ?? null;
  const variationCopy = variationPaymentCopy[locale];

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
        title={title}
        meta={
          <StatusBadge locale={locale} status={stageBadge(stage)}>
            {copy.stages[stage]}
          </StatusBadge>
        }
        description={copy.description}
        actions={
          seesAmounts && calculation ? (
            <Button asChild variant="outline">
              <Link href={`${contractPath}/payments/certificates/${encodeURIComponent(claimId)}/print`}>
                {copy.print}
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6 max-xl:order-2">
          {calculation ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>{copy.calcTitle}</CardTitle>
                  <CardDescription>{variation ? variationCopy.calcDescription : copy.calcDescription}</CardDescription>
                </CardHeader>
                <CardContent>
                  <CertificateAmounts locale={locale} calculation={calculation} />
                </CardContent>
              </Card>
              {calculation.starting_figures ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{paymentRuleChangeCopy[locale].figuresTitle}</CardTitle>
                    <CardDescription>{paymentRuleChangeCopy[locale].figuresHint}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <StartingFiguresList locale={locale} figures={calculation.starting_figures} currency={currency} />
                  </CardContent>
                </Card>
              ) : null}
              {calculation.lines.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{copy.linesTitle}</CardTitle>
                    <CardDescription>{copy.linesDescription}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <CertificateLines locale={locale} calculation={calculation} />
                  </CardContent>
                </Card>
              ) : null}
              {calculation.variation_lines?.length ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{variationCopy.linesTitle}</CardTitle>
                    <CardDescription>{variationCopy.linesDescription}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <CertificateVariationLines locale={locale} calculation={calculation} />
                  </CardContent>
                </Card>
              ) : null}
            </>
          ) : seesAmounts && hasRules && approved ? (
            <Card>
              <CardHeader>
                <CardTitle>{copy.beforeRules}</CardTitle>
                <CardDescription>{copy.beforeRulesHint}</CardDescription>
                {typeof certificate.approved_minor === "number" ? (
                  <p className="font-medium text-sm">
                    {interpolate(copy.beforeRulesAmount, { amount: money(certificate.approved_minor) })}
                  </p>
                ) : null}
              </CardHeader>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>
                  {seesAmounts ? (hasRules ? copy.notCertified : copy.oldContract) : copy.stages[stage]}
                </CardTitle>
                <CardDescription>
                  {seesAmounts
                    ? variation?.returned_reason
                      ? interpolate(variationCopy.returnedBecause, { reason: variation.returned_reason })
                      : hasRules
                        ? variation
                          ? variationCopy.notCertified
                          : copy.notCertifiedHint
                        : copy.oldContractHint
                    : copy.noAmounts}
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </div>
        <aside className="flex flex-col gap-6 max-xl:order-1">
          {calculation ? (
            <Card>
              <CardHeader>
                <CardDescription>{copy.payTitle}</CardDescription>
                <p className="font-semibold text-2xl tabular-nums">
                  <bdi dir="ltr">
                    {money(approved ? certificate.approved_minor : Math.max(0, calculation.this_certificate.to_pay))}
                  </bdi>
                </p>
                {certificate.payment_due_date ? (
                  <CardDescription>
                    {interpolate(copy.dueOn, { date: date(certificate.payment_due_date) })}
                  </CardDescription>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {differs ? (
                  <dl className="space-y-2">
                    <Pair label={copy.calculated}>{money(certificate.calculated_minor)}</Pair>
                    <Pair label={copy.approved}>{money(certificate.approved_minor)}</Pair>
                    <Pair label={copy.difference}>{money(Math.abs(certificate.difference_minor ?? 0))}</Pair>
                    {certificate.reason ? (
                      <div>
                        <dt className="text-muted-foreground">{copy.reason}</dt>
                        <dd className="mt-1 whitespace-pre-wrap" dir="auto">
                          {certificate.reason}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
                {certificate.approved_at ? (
                  <p>{interpolate(copy.approvedOn, { date: date(certificate.approved_at) })}</p>
                ) : null}
                {stage === "nothing-to-pay" ? <p>{copy.nothingToPay}</p> : null}
                {approved && stage !== "nothing-to-pay" ? (
                  <Button asChild variant="outline" className="w-full">
                    <Link href={`${contractPath}/payments#ipc-payment-${claimId}`}>{copy.recordPayment}</Link>
                  </Button>
                ) : null}
                {blocked ? (
                  <Alert>
                    <AlertDescription>
                      {interpolate(copy.blocked[blocked], {
                        due: money(
                          shareMinor(calculation.contract_value_minor, calculation.rules.advance_basis_points),
                        ),
                        paid: money(calculation.advance_paid_minor),
                      })}
                      {blocked === "advance-unpaid" ? (
                        <>
                          {" "}
                          <Link
                            href={`${contractPath}/payments/advance`}
                            className="text-primary underline underline-offset-4"
                          >
                            {contractPaymentCopy[locale].link}
                          </Link>
                        </>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : null}
                {stage === "with-owner" && !blocked ? (
                  certificate.can_approve && calculation.currency ? (
                    <CertificateApproval
                      locale={locale}
                      contractId={contractId}
                      claimId={claimId}
                      businessVersion={certificate.business_version}
                      concurrencyVersion={certificate.concurrency_version}
                      certificateNumber={calculation.certificate_number}
                      currency={calculation.currency}
                      calculatedMinor={calculation.this_certificate.to_pay}
                      digest={calculation.digest}
                    />
                  ) : (
                    <p className="text-muted-foreground">{copy.waiting}</p>
                  )
                ) : null}
                {certificate.can_approve ? (
                  variation ? (
                    <VariationSendBack locale={locale} contractId={contractId} claimId={claimId} />
                  ) : (
                    <p>
                      <Link href={`${contractPath}/payments`} className="text-primary underline underline-offset-4">
                        {copy.disputeLink}
                      </Link>
                    </p>
                  )
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>{copy.pathTitle}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3 text-sm">
                {copy.path.map((step, index) => (
                  <li
                    key={step}
                    className="flex items-baseline gap-2"
                    aria-current={index === done ? "step" : undefined}
                  >
                    <span aria-hidden="true" className={index < done ? "text-success" : "text-muted-foreground"}>
                      {index < done ? "✓" : index === done ? "●" : "○"}
                    </span>
                    <span className={index === done ? "font-semibold" : index > done ? "text-muted-foreground" : ""}>
                      {step}
                      {index <= done ? (
                        <span className="sr-only"> ({index < done ? copy.pathDone : copy.pathNow})</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </aside>
      </div>
    </PageFrame>
  );
}

function Pair({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">
        <bdi dir="ltr">{children}</bdi>
      </dd>
    </div>
  );
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = paymentCertificateCopy[locale];
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailable}</CardTitle>
        <CardDescription>{copy.unavailableHint}</CardDescription>
      </CardHeader>
    </Card>
  );
}

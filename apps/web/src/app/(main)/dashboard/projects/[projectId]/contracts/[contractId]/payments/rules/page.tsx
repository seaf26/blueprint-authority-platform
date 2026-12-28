import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { percent } from "@/lib/contract-payments.mjs";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import { formatProjectDate } from "@/lib/i18n/project-date";
import { answerSteps, proposalBadge, type RuleProposal, type VisibleRuleState } from "@/lib/payment-rule-changes.mjs";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { paymentRuleState } from "@/server/payment-rules";
import { projectTimeZone } from "@/server/project-time-zone";

import { RulesList } from "../../draft/payment-rules-card";
import { AnswerRules, PrepareRules } from "./rule-change-forms";
import { StartingFiguresList } from "./starting-figures";

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  return { title: `${paymentRuleChangeCopy[locale].title} | Blueprint Authority` };
}

/** The payment rules in force, and agreeing new ones after the contract was signed (spec 363, section 7). */
export default async function Page({ params }: Props) {
  const [{ projectId, contractId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (![projectId, contractId].every((value) => UUID.test(value))) return <Unavailable locale={locale} />;
  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    paymentRuleState(handle, contractId),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  if (result.status !== "ready") return <Unavailable locale={locale} />;
  const timeZone = await projectTimeZone(
    handle,
    projectId,
    project.status === "ready" ? project.project.settings.timezone : null,
  );
  const copy = paymentRuleChangeCopy[locale];
  const { data } = result;
  const contractPath = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;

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
        description={copy.description}
      />
      {!data.contract_active ? (
        <Notice title={copy.notSigned} hint={copy.notSignedHint}>
          <Link href={`${contractPath}/draft#payment-rules`} className="text-primary underline underline-offset-4">
            {copy.openDraft}
          </Link>
        </Notice>
      ) : data.sees_rules ? (
        <Agreement locale={locale} timeZone={timeZone} contractId={contractId} state={data} />
      ) : (
        <Notice title={copy.notSeen} hint={copy.notSeenHint} />
      )}
    </PageFrame>
  );
}

function Agreement({
  locale,
  timeZone,
  contractId,
  state,
}: {
  locale: DashboardLocale;
  timeZone: string;
  contractId: string;
  state: VisibleRuleState;
}) {
  const copy = paymentRuleChangeCopy[locale];
  const rulesCopy = onboardingMessages[locale].contractDraft.paymentRules;
  const { proposal, rules, currency } = state;
  const pending = proposal && proposal.status !== "in-force" ? proposal : null;
  // Withdrawn rules need no reading, and refused ones come back filled in the form below for the person who prepares them.
  const withdrawn = pending?.status === "withdrawn";
  const inFull = !withdrawn && !(pending?.status === "refused" && state.can_prepare);
  return (
    <div className="flex flex-col gap-6">
      {pending ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>{copy.proposalTitle}</CardTitle>
              <StatusBadge locale={locale} status={proposalBadge(pending.status)}>
                {copy.statuses[pending.status]}
              </StatusBadge>
            </div>
            <CardDescription>
              {interpolate(copy.preparedOn, { date: formatProjectDate(pending.prepared_at, locale, timeZone) })}.{" "}
              {pending.status === "outdated"
                ? copy.outdatedHint
                : pending.status === "refused" || pending.status === "withdrawn"
                  ? copy.refusedHint
                  : copy.fromNext}
            </CardDescription>
          </CardHeader>
          {withdrawn ? null : (
            <CardContent className="space-y-6">
              <Steps locale={locale} timeZone={timeZone} proposal={pending} />
              {inFull ? (
                <>
                  {pending.starting_figures ? (
                    <section className="space-y-2">
                      <h3 className="font-medium text-sm">{copy.figuresTitle}</h3>
                      <p className="text-muted-foreground text-xs">{copy.figuresHint}</p>
                      <StartingFiguresList locale={locale} figures={pending.starting_figures} currency={currency} />
                    </section>
                  ) : null}
                  <section className="space-y-3">
                    <h3 className="font-medium text-sm">{copy.rulesTitle}</h3>
                    <RulesList locale={locale} copy={rulesCopy} rules={pending.rules} before={rules} />
                    <p className="text-muted-foreground text-xs">
                      {interpolate(copy.retentionNote, { rate: percent(state.retention_basis_points, locale) })}
                    </p>
                  </section>
                </>
              ) : null}
              <AnswerRules
                key={`${pending.id}-${pending.status}`}
                locale={locale}
                contractId={contractId}
                proposal={pending}
                canAnswer={state.can_answer}
                canWithdraw={state.can_withdraw}
              />
            </CardContent>
          )}
        </Card>
      ) : null}
      {rules ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.inForce}</CardTitle>
            <CardDescription>{state.agreed_after_signing ? copy.inForceAgreed : copy.inForceSigned}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <p className="text-sm">
              {copy.retentionRate}: <span className="font-medium">{percent(state.retention_basis_points, locale)}</span>
            </p>
            <RulesList locale={locale} copy={rulesCopy} rules={rules} />
            {state.starting_figures ? (
              <section className="space-y-2">
                <h3 className="font-medium text-sm">{copy.figuresTitle}</h3>
                <p className="text-muted-foreground text-xs">{copy.figuresHint}</p>
                <StartingFiguresList locale={locale} figures={state.starting_figures} currency={currency} />
              </section>
            ) : null}
            {proposal?.status === "in-force" ? <Steps locale={locale} timeZone={timeZone} proposal={proposal} /> : null}
          </CardContent>
        </Card>
      ) : state.can_prepare || pending ? null : (
        <Notice title={copy.noRules} hint={copy.noRulesHint} />
      )}
      {state.can_prepare ? (
        <Card>
          <CardHeader>
            <CardTitle>{rules ? copy.changeTitle : copy.prepareTitle}</CardTitle>
            <CardDescription>{rules ? copy.changeHint : copy.prepareHint}</CardDescription>
          </CardHeader>
          <CardContent>
            <PrepareRules
              key={`${state.rules_version}-${proposal?.id ?? ""}-${proposal?.status ?? ""}`}
              locale={locale}
              contractId={contractId}
              state={state}
              rulesCopy={rulesCopy}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/** The two confirmations in their order, with any reason given. */
function Steps({ locale, timeZone, proposal }: { locale: DashboardLocale; timeZone: string; proposal: RuleProposal }) {
  const copy = paymentRuleChangeCopy[locale];
  const mark = { done: "✓", now: "●", next: "○", stopped: "✕" };
  return (
    <ol className="space-y-3 text-sm">
      {answerSteps(proposal).map(({ role, state, answer }) => (
        <li key={role} className="flex items-baseline gap-2" aria-current={state === "now" ? "step" : undefined}>
          <span aria-hidden="true" className={state === "done" ? "text-success" : "text-muted-foreground"}>
            {mark[state]}
          </span>
          <div>
            <p>
              <span className="font-medium">{copy.steps[role]}</span>{" "}
              <span className="text-muted-foreground">
                {copy.stepStates[state]}
                {answer
                  ? ` ${interpolate(copy.answeredOn, { date: formatProjectDate(answer.answered_at, locale, timeZone) })}`
                  : null}
              </span>
            </p>
            {answer?.reason ? (
              <p className="mt-1 whitespace-pre-wrap">
                {copy.reasonGiven}: <span dir="auto">{answer.reason}</span>
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Notice({ title, hint, children }: { title: string; hint: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{hint}</CardDescription>
        {children ? <p className="text-sm">{children}</p> : null}
      </CardHeader>
    </Card>
  );
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = paymentRuleChangeCopy[locale];
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <Notice title={copy.unavailable} hint={copy.unavailableHint} />
    </div>
  );
}

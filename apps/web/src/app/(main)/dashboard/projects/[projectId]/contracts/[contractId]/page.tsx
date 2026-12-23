import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { cn } from "cn";
import { Check } from "lucide-react";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { BlockerHelp } from "@/components/blocker-help";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { contractSigningBlockers, executionBlockerCopy } from "@/lib/i18n/execution-blocker-copy";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";
import { contractSiteHandover, permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import type { ContractSiteHandover } from "@/server/auth/dashboard-data.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { projectTimeZone } from "@/server/project-time-zone";

import type { AppointmentRow } from "../../../../_components/consultant-appointments-panel";
import { StatCards } from "../../../../_components/stat-cards";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import {
  type ContractGates,
  contractGates,
  contractPhase,
  contractSignatures,
  type GateState,
  HANDOVER_ROLES,
  handoverSignatures,
  passedGates,
  SIGNING_ROLES,
} from "./contract-overview.mjs";
import type { DraftData } from "./draft/contract-draft-workspace";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = { params: Promise<{ projectId: string; contractId: string }> };
type Copy = (typeof dashboardMessages)[DashboardLocale]["workspace"]["contractOverview"];

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${dashboardMessages[locale].workspace.contractOverview.title} | Blueprint Authority` };
}

function money(minor: number, currency: string | null, locale: DashboardLocale) {
  const amount = (minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${amount} ${currency ?? ""}`.trim();
}

/** Stitch's W-04 contract and mobilisation record, built only from records this viewer may read. */
export default async function ContractOverviewPage({ params }: Props) {
  const [{ projectId, contractId }, cookieStore] = await Promise.all([params, cookies()]);
  if (!UUID.test(projectId) || !UUID.test(contractId)) notFound();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const contractPath = `/api/v1/contracts/${encodeURIComponent(contractId)}`;
  const [project, handoverResult, draftResult, appointmentsResult] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    contractSiteHandover(handle, contractId),
    onboardingSessionRequest(handle, "GET", `${contractPath}/draft`),
    onboardingSessionRequest(handle, "GET", `${contractPath}/execution-appointments`),
  ]);
  if (handoverResult.status === "unauthenticated" || draftResult.status === "unauthenticated")
    redirect("/auth/v2/login");

  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
  const timeZone = await projectTimeZone(
    handle,
    projectId,
    project.status === "ready" ? project.project.settings.timezone : null,
  );
  const copy = dashboardMessages[locale].workspace.contractOverview;

  const contract = handoverResult.status === "ready" ? handoverResult.contract : null;
  const handover = handoverResult.status === "ready" ? handoverResult.handover : null;
  const draft = draftResult.status === "ok" ? (draftResult.data as DraftData) : null;
  const appointments =
    appointmentsResult.status === "ok"
      ? ((appointmentsResult.data as { items?: AppointmentRow[] } | null)?.items ?? [])
      : null;

  const gates = contractGates(contract, draft);
  const phase = contractPhase(gates);
  const passed = passedGates(gates);
  const handoverSigned = handoverSignatures(handover);
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;
  const hidden = "—";

  let siteValue: string = hidden;
  if (contract) siteValue = contract.siteActivation === "Available" ? copy.statSiteOpen : copy.statSiteLocked;
  let programmeValue: string = hidden;
  if (contract)
    programmeValue =
      contract.programmeStatus === "BaselineLocked" ? copy.statProgrammeApproved : copy.statProgrammePending;
  const retentionPercent = draft
    ? new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { style: "percent", maximumFractionDigits: 2 }).format(
        draft.retention_basis_points / 10000,
      )
    : hidden;

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <>
            {phase ? (
              <span className="border-foreground self-center rounded-full border px-3 py-1 text-xs font-medium">
                {copy.phases[phase]}
              </span>
            ) : null}
            {/* Shown only to people who can open the draft (owner decision 9 Dec: no links the viewer cannot use). */}
            {draft ? (
              <Button asChild variant="outline">
                <Link href={`${base}/draft`}>{copy.openDraft}</Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href={`${base}/handover`}>{copy.openHandover}</Link>
            </Button>
          </>
        }
      />
      <p className="text-muted-foreground -mt-3 text-sm">
        {project.status === "ready" ? (
          <>
            {copy.project}:{" "}
            <Link
              className="text-foreground font-medium underline-offset-4 hover:underline"
              href={`/dashboard/projects/${encodeURIComponent(projectId)}`}
            >
              <bdi dir="auto">{project.project.label}</bdi>
            </Link>
            {" · "}
          </>
        ) : null}
        {draft ? (
          <>
            {copy.contractor}:{" "}
            <bdi className="text-foreground font-medium" dir="auto">
              {draft.awarded_company_label}
            </bdi>
            {" · "}
          </>
        ) : null}
        {interpolate(copy.reference, { ref: contractId.slice(0, 8) })}
      </p>

      <StatCards
        label={copy.statsLabel}
        cards={[
          {
            id: "value",
            label: copy.statValue,
            value: draft ? money(draft.totals.contract_value_minor, draft.currency, locale) : hidden,
            note: draft
              ? interpolate(copy.statValueNote, { count: format.format(draft.totals.line_count) })
              : copy.notVisible,
          },
          {
            id: "retention",
            label: copy.statRetention,
            value: retentionPercent,
            note: draft
              ? interpolate(copy.statRetentionNote, {
                  amount: money(draft.totals.retention_minor, draft.currency, locale),
                })
              : copy.notVisible,
          },
          {
            id: "site",
            label: copy.statSite,
            value: siteValue,
            note: contract
              ? interpolate(copy.statSiteNote, {
                  signed: format.format(handoverSigned.signed),
                  total: format.format(handoverSigned.total),
                })
              : copy.notVisible,
          },
          {
            id: "programme",
            label: copy.statProgramme,
            value: programmeValue,
            note: contract ? copy.statProgrammeNote : copy.notVisible,
          },
        ]}
      />

      <Card>
        <CardHeader className="gap-3 sm:flex sm:flex-wrap sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 basis-80 space-y-1.5">
            <CardTitle>{copy.gatesTitle}</CardTitle>
            <CardDescription className="max-w-3xl leading-6">{copy.gatesDescription}</CardDescription>
          </div>
          {passed.known > 0 ? (
            <span className="border-foreground self-start rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap">
              {interpolate(copy.gatesPassed, { passed: format.format(passed.passed), total: format.format(2) })}
            </span>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid gap-3 lg:grid-cols-3">
            <GateCard copy={copy} gate="signedContract" state={gates.signedContract} number={format.format(1)}>
              <SignedContractDetail
                copy={copy}
                locale={locale}
                timeZone={timeZone}
                draft={draft}
                projectId={projectId}
                contractId={contractId}
              />
            </GateCard>
            <GateCard copy={copy} gate="siteHandover" state={gates.siteHandover} number={format.format(2)}>
              <HandoverDetail
                copy={copy}
                locale={locale}
                timeZone={timeZone}
                visible={handoverResult.status === "ready"}
                handover={handover}
                signatures={handoverSigned.byRole}
                format={format}
              />
            </GateCard>
            <GateCard copy={copy} gate="baselineProgramme" state={gates.baselineProgramme} number="!">
              <p className="text-muted-foreground text-xs leading-5">{copy.programmeNote}</p>
              <Link className="text-xs font-medium underline underline-offset-4" href={`${base}/programme`}>
                {copy.openProgramme}
              </Link>
            </GateCard>
          </ol>
          {contract ? (
            <p
              className={cn(
                "rounded-md border px-4 py-3 text-sm font-medium",
                contract.siteActivation === "Available" && "border-foreground bg-foreground text-background",
              )}
            >
              {contract.siteActivation === "Available" ? copy.siteOpenBanner : copy.siteLockedBanner}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Owner rule 10 Dec 2026: the contract's key facts (contractor, payment period, completion date) show at once. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <TermsCard
          copy={copy}
          locale={locale}
          timeZone={timeZone}
          draft={draft}
          retentionPercent={retentionPercent}
          base={base}
          format={format}
        />
        <AppointmentsCard copy={copy} locale={locale} timeZone={timeZone} appointments={appointments} base={base} />
      </div>
    </PageFrame>
  );
}

function GateCard({
  copy,
  gate,
  state,
  number,
  children,
}: {
  copy: Copy;
  gate: keyof ContractGates;
  state: GateState;
  number: string;
  children: React.ReactNode;
}) {
  const warning = gate === "baselineProgramme";
  const stateLabel = warning ? copy.programmeStates[state] : copy.gateStates[state];
  return (
    <li
      className={cn(
        "space-y-3 rounded-md border p-4",
        state === "unknown" && "border-dashed",
        warning && "bg-muted/40",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
            state === "complete" && "border-foreground bg-foreground text-background",
          )}
        >
          {state === "complete" ? <Check aria-hidden="true" className="size-4" /> : number}
        </span>
        <span
          className={cn(
            "text-xs",
            state === "unknown" || state === "upcoming" ? "text-muted-foreground" : "font-medium",
          )}
        >
          {stateLabel}
        </span>
      </div>
      <div className="space-y-1">
        <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{copy.gateLabels[gate]}</p>
        <p className="text-sm font-medium leading-5">{copy.gateTitles[gate]}</p>
      </div>
      <div className="space-y-2">{children}</div>
    </li>
  );
}

function RoleLine({ label, at }: { label: string; at: string | null }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
      <span className="font-medium">{label}</span>
      <span className={cn(at ? "" : "text-muted-foreground")}>{at ?? "—"}</span>
    </li>
  );
}

function SignedContractDetail({
  copy,
  locale,
  timeZone,
  draft,
  projectId,
  contractId,
}: {
  copy: Copy;
  locale: DashboardLocale;
  timeZone: string;
  draft: DraftData | null;
  projectId: string;
  contractId: string;
}) {
  if (!draft) return <p className="text-muted-foreground text-xs">{copy.notVisible}</p>;
  const signatures = contractSignatures(draft);
  const blockers = onboardingMessages[locale].contractDraft.signing.blockers as Record<string, string>;
  return (
    <>
      <ul className="space-y-1.5">
        {SIGNING_ROLES.map((role) => (
          <RoleLine
            key={role}
            label={copy.roles[role]}
            at={
              signatures[role]
                ? interpolate(copy.signedOn, { date: formatProjectDateTime(signatures[role], locale, timeZone) })
                : copy.notSigned
            }
          />
        ))}
      </ul>
      {/* Owner rule 17 Dec 2026: each gap says why and who fixes it; this overview only shows, it tells nobody. */}
      {draft.state === "Draft" && draft.signing_blockers.length > 0 ? (
        <BlockerHelp
          projectId={projectId}
          blockers={contractSigningBlockers(locale, draft.signing_blockers, projectId, contractId, blockers)}
          title={executionBlockerCopy[locale].signTitle}
        />
      ) : null}
      <p className="text-muted-foreground text-xs">
        {copy.fingerprint}{" "}
        <bdi dir="ltr">
          <code className="font-mono">{draft.content_digest.slice(0, 16)}…</code>
        </bdi>
      </p>
    </>
  );
}

function HandoverDetail({
  copy,
  locale,
  timeZone,
  visible,
  handover,
  signatures,
  format,
}: {
  copy: Copy;
  locale: DashboardLocale;
  timeZone: string;
  visible: boolean;
  handover: ContractSiteHandover | null;
  signatures: Record<string, string | null>;
  format: Intl.NumberFormat;
}) {
  if (!visible) return <p className="text-muted-foreground text-xs">{copy.notVisible}</p>;
  if (!handover) return <p className="text-muted-foreground text-xs">{copy.noHandover}</p>;
  return (
    <>
      <ul className="space-y-1.5">
        {HANDOVER_ROLES.map((role) => (
          <RoleLine
            key={role}
            label={copy.roles[role]}
            at={
              signatures[role]
                ? interpolate(copy.signedOn, { date: formatProjectDateTime(signatures[role], locale, timeZone) })
                : copy.notSigned
            }
          />
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        {interpolate(copy.handoverVersion, {
          version: format.format(handover.businessVersion),
          date: formatProjectDate(handover.effectiveDate, locale, timeZone),
        })}
      </p>
    </>
  );
}

function TermsCard({
  copy,
  locale,
  timeZone,
  draft,
  retentionPercent,
  base,
  format,
}: {
  copy: Copy;
  locale: DashboardLocale;
  timeZone: string;
  draft: DraftData | null;
  retentionPercent: string;
  base: string;
  format: Intl.NumberFormat;
}) {
  const rows: Array<[string, string]> = draft
    ? [
        [copy.terms.contractor, draft.awarded_company_label],
        [copy.terms.value, money(draft.totals.contract_value_minor, draft.currency, locale)],
        [copy.terms.currency, draft.currency ?? copy.notSet],
        [copy.terms.retention, `${retentionPercent} · ${money(draft.totals.retention_minor, draft.currency, locale)}`],
        [
          copy.terms.paymentPeriod,
          draft.payment_period_days === null
            ? copy.notSet
            : interpolate(copy.terms.days, { days: format.format(draft.payment_period_days) }),
        ],
        [
          copy.terms.completion,
          draft.completion_date ? formatProjectDate(draft.completion_date, locale, timeZone) : copy.notSet,
        ],
        [copy.terms.lines, format.format(draft.totals.line_count)],
      ]
    : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.terms.title}</CardTitle>
        <CardDescription>{copy.terms.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {draft ? (
          <dl className="divide-y text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium tabular-nums">
                  <bdi dir="auto">{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-muted-foreground text-sm">{copy.notVisible}</p>
        )}
        {draft ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`${base}/draft`}>{copy.openDraft}</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AppointmentsCard({
  copy,
  locale,
  timeZone,
  appointments,
  base,
}: {
  copy: Copy;
  locale: DashboardLocale;
  timeZone: string;
  appointments: AppointmentRow[] | null;
  base: string;
}) {
  const text = onboardingMessages[locale].appointments;
  const statuses = text.statuses as Record<string, string>;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.appointments.title}</CardTitle>
        <CardDescription>{copy.appointments.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {appointments === null ? <p className="text-muted-foreground text-sm">{copy.notVisible}</p> : null}
        {appointments !== null && appointments.length === 0 ? (
          <p className="text-muted-foreground text-sm">{text.empty}</p>
        ) : null}
        {appointments !== null && appointments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pe-4 text-start font-medium">{text.company}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.status}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.from}</th>
                  <th className="py-2 text-start font-medium">{text.until}</th>
                </tr>
              </thead>
              <tbody>
                {appointments.map((appointment) => (
                  <tr key={appointment.appointment_id} className="border-b last:border-0">
                    <td className="py-2.5 pe-4 font-medium">
                      <bdi dir="auto">{appointment.consultant_company_label}</bdi>
                    </td>
                    <td className="py-2.5 pe-4">{statuses[appointment.status] ?? appointment.status}</td>
                    <td className="py-2.5 pe-4 whitespace-nowrap">
                      {formatProjectDate(appointment.effective_from, locale, timeZone)}
                    </td>
                    <td className="py-2.5 whitespace-nowrap">
                      {appointment.effective_until
                        ? formatProjectDate(appointment.effective_until, locale, timeZone)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`${base}/appointments`}>{copy.appointments.manage}</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href={`${base}/team`}>{copy.appointments.team}</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import {
  parseTransmittalRecord,
  type TransmittalRecord,
  type TransmittalViewerSide,
  transmittalRegisterHref,
} from "../transmittal-register.mjs";

import { oneLanguage } from "@/lib/i18n/one-language.mjs";

type Props = { params: Promise<{ projectId: string; transmittalId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].transmittalRegister;
  return { title: copy.record.metadataTitle, description: copy.metadataDescription };
}

/** Stitch S06: one transmittal's bundle and receipt record, read-only. */
export default async function Page({ params }: Props) {
  const { projectId, transmittalId } = await params;
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId) || !UUID.test(transmittalId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/transmittals/${transmittalId}`),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  if (result.status === "failed" && result.httpStatus === 404) return <Unavailable locale={locale} />;
  const read = result.status === "ok" ? parseTransmittalRecord(result.data) : null;
  if (read && (read.projectId !== projectId || read.transmittal.id.toLowerCase() !== transmittalId.toLowerCase())) {
    return <Unavailable locale={locale} />;
  }

  const copy = dashboardMessages[locale].transmittalRegister;
  const record = copy.record;
  const t = read?.transmittal ?? null;

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={record.eyebrow}
        title={t?.issueNumber ? <bdi dir="ltr">{t.issueNumber}</bdi> : record.draftTitle}
        description={
          t
            ? interpolate(record.description, { from: t.consultantLabel, to: t.recipientLabel })
            : copy.metadataDescription
        }
        action={
          <>
            <Button asChild variant="outline">
              <Link href={transmittalRegisterHref(projectId)}>{record.backToList}</Link>
            </Button>
            <Button asChild>
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/review`}>{copy.openReview}</Link>
            </Button>
          </>
        }
      />
      {t && read ? (
        <RecordView locale={locale} timeZone={timeZone} projectId={projectId} t={t} viewerSide={read.viewerSide} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.loadErrorTitle}</CardTitle>
            <CardDescription>{copy.loadErrorBody}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}

function RecordView({
  locale,
  timeZone,
  projectId,
  t,
  viewerSide,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  t: TransmittalRecord;
  viewerSide: TransmittalViewerSide;
}) {
  const copy = dashboardMessages[locale].transmittalRegister;
  const record = copy.record;
  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const dateTime = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });
  const when = (value: string | null) => (value ? dateTime.format(new Date(value)) : null);
  const statuses: Record<string, string> = record.statuses;
  const steps = [
    { label: record.stepCreated, at: when(t.createdAt), by: t.createdByLabel },
    { label: record.stepIssued, at: when(t.sentAt), by: t.issuedByLabel },
    { label: record.stepReceived, at: when(t.receivedAt), by: t.receivedByLabel },
    {
      label: record.stepDue,
      at: when(t.reviewDueAt),
      by: null,
      empty: t.receivedAt ? record.noDueDate : record.notYet,
      late: t.overdue,
    },
    {
      label: record.stepDecided,
      at: t.stage === "decided" ? interpolate(record.decidedCount, counts(t, numberFormat)) : null,
      by: null,
      empty: t.receivedAt ? interpolate(record.decidedCount, counts(t, numberFormat)) : record.notYet,
    },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{record.trackingTitle}</CardTitle>
            <div>
              <Badge variant={t.stage === "decided" ? "default" : "secondary"}>{copy.stages[t.stage]}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-4 border-s ps-4">
              {steps.map((step) => (
                <li key={step.label} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -start-[1.3rem] top-1.5 size-2.5 rounded-full border ${step.at ? "border-foreground bg-foreground" : "bg-background"}`}
                  />
                  <p className="text-sm font-medium">{step.label}</p>
                  <p className="text-muted-foreground text-xs">
                    {step.at ?? step.empty ?? record.notYet}
                    {step.at && step.by ? ` · ${interpolate(record.by, { name: step.by })}` : ""}
                  </p>
                  {step.late ? (
                    <Badge className="mt-1" variant="destructive">
                      {copy.overdue}
                    </Badge>
                  ) : null}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{record.detailsTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{record.from}</dt>
              <dd>{t.consultantLabel}</dd>
              <dt className="text-muted-foreground">{record.to}</dt>
              <dd>{t.recipientLabel}</dd>
              <dt className="text-muted-foreground">{record.coverLetter}</dt>
              <dd>{t.hasCoverLetter ? record.coverLetterYes : record.coverLetterNo}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{record.reviewersTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {viewerSide === "consultant" ? (
              <p className="text-muted-foreground text-sm">{record.reviewersOwnerOnly}</p>
            ) : null}
            {viewerSide === "owner" && t.reviewers.length === 0 ? (
              <p className="text-muted-foreground text-sm">{record.reviewersNone}</p>
            ) : null}
            {viewerSide === "owner" && t.reviewers.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm">
                {t.reviewers.map((reviewer) => (
                  <li key={`${reviewer.label}-${reviewer.assignedAt}`}>{reviewer.label}</li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        <Card className="overflow-hidden p-0">
          <CardHeader className="px-4 pt-4">
            <CardTitle>{record.documentsTitle}</CardTitle>
            <CardDescription>
              {t.drawingCount === 1
                ? copy.drawingOne
                : interpolate(copy.drawings, { count: numberFormat.format(t.drawingCount) })}
            </CardDescription>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs">
                <tr>
                  <th className="px-4 py-2 text-start font-medium">{record.columnDrawing}</th>
                  <th className="px-4 py-2 text-start font-medium">{record.columnRevision}</th>
                  <th className="px-4 py-2 text-start font-medium">{record.columnDiscipline}</th>
                  <th className="px-4 py-2 text-start font-medium">{record.columnCurrent}</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {t.documents.map((document) => (
                  <tr key={document.revisionId} className="align-top">
                    <td className="px-4 py-3">
                      <bdi className="font-medium" dir="ltr">
                        {document.drawingNumber ?? "—"}
                      </bdi>
                      <p className="text-muted-foreground text-xs" dir="auto">
                        {document.title ? oneLanguage(document.title, locale) : record.untitled}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <bdi dir="ltr">{document.revisionCode}</bdi>
                    </td>
                    <td className="px-4 py-3">{copy.disciplines[document.discipline]}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">
                        {document.currentStatus === null
                          ? record.unknownStatus
                          : (statuses[document.currentStatus] ?? document.currentStatus.replaceAll(/[-_]/g, " "))}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Link
                        className="text-xs underline underline-offset-4"
                        href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(document.drawingId)}/revisions`}
                      >
                        {record.openRevisions}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {t.hiddenDrawingCount > 0 ? (
          <p className="text-muted-foreground text-sm">
            {interpolate(record.hiddenNote, { count: numberFormat.format(t.hiddenDrawingCount) })}
          </p>
        ) : null}
        <p className="text-muted-foreground text-sm">{record.actionNote}</p>
      </div>
    </div>
  );
}

function counts(t: TransmittalRecord, numberFormat: Intl.NumberFormat) {
  return { decided: numberFormat.format(t.decidedDrawingCount), total: numberFormat.format(t.drawingCount) };
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].transmittalRegister.record;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}

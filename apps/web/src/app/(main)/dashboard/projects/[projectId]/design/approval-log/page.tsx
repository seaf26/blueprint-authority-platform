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

import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { type ApprovalLog, parseApprovalLog } from "../design-exports.mjs";
import { ExportCsvButton } from "../export-csv-button";

import { oneLanguage } from "@/lib/i18n/one-language.mjs";

type Props = { params: Promise<{ projectId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].designExports.approvalLog;
  return { title: copy.metadataTitle, description: copy.description };
}

/** Stitch M5/M7: the approval log, every CEO decision on a drawing revision in the disciplines the reader can see. */
export default async function Page({ params }: Props) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/approval-log`),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  const log = result.status === "ok" ? parseApprovalLog(result.data) : null;
  if (!log || log.projectId !== projectId) return <Unavailable locale={locale} />;

  const copy = dashboardMessages[locale].designExports.approvalLog;
  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/review-times`}>
                {dashboardMessages[locale].designExports.reviewTimes.open}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design`}>{copy.backToDrawings}</Link>
            </Button>
          </div>
        }
      />
      <ApprovalTable locale={locale} timeZone={timeZone} projectId={projectId} log={log} />
    </PageFrame>
  );
}

function ApprovalTable({
  locale,
  timeZone,
  projectId,
  log,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  log: ApprovalLog;
}) {
  const exportsCopy = dashboardMessages[locale].designExports;
  const copy = exportsCopy.approvalLog;
  const columns = exportsCopy.approvalColumns;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>{copy.tableCaption}</CardTitle>
          <CardDescription>
            {log.disciplines < 5 ? interpolate(copy.coverageSome, { count: number.format(log.disciplines) }) : null}
            {log.truncated ? ` ${copy.truncated}` : null}
          </CardDescription>
        </div>
        <ExportCsvButton locale={locale} projectId={projectId} list="approval-log" />
      </CardHeader>
      <CardContent>
        {log.items.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">{copy.empty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <caption className="sr-only">{copy.tableCaption}</caption>
              <thead>
                <tr className="text-muted-foreground border-b text-xs">
                  <th className="py-2 pe-4 text-start font-medium">{columns.decided}</th>
                  <th className="py-2 pe-4 text-start font-medium">{columns.drawing}</th>
                  <th className="py-2 pe-4 text-start font-medium">{columns.discipline}</th>
                  <th className="py-2 pe-4 text-start font-medium">{columns.revision}</th>
                  <th className="py-2 pe-4 text-start font-medium">{columns.decision}</th>
                  <th className="py-2 pe-4 text-start font-medium">{columns.signer}</th>
                  <th className="py-2 text-start font-medium">{columns.decider}</th>
                </tr>
              </thead>
              <tbody>
                {log.items.map((item) => (
                  <tr key={item.decisionId} className="border-b align-top last:border-0">
                    <td className="py-3 pe-4 whitespace-nowrap">{date.format(new Date(item.decidedAt))}</td>
                    <td className="py-3 pe-4">
                      <Link
                        className="font-medium underline-offset-4 hover:underline"
                        href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(item.drawingId)}/revisions`}
                      >
                        <bdi dir="ltr">{item.drawingNumber}</bdi>
                      </Link>
                      <p className="text-muted-foreground" dir="auto">
                        {oneLanguage(item.drawingTitle, locale)}
                      </p>
                    </td>
                    <td className="py-3 pe-4">{disciplines[item.discipline]}</td>
                    <td className="py-3 pe-4">
                      <bdi dir="ltr">{item.revisionCode}</bdi>
                    </td>
                    <td className="py-3 pe-4">
                      <Badge variant={item.decision === "approved" ? "default" : "outline"}>
                        {exportsCopy.decisions[item.decision]}
                      </Badge>
                      {item.reason ? (
                        <p className="text-muted-foreground mt-1 max-w-xs text-xs" dir="auto">
                          {columns.reason}: {item.reason}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3 pe-4">{item.technicalSignerLabel ?? "—"}</td>
                    <td className="py-3">{item.decidedByLabel ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].designExports.approvalLog;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}

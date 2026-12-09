import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { projectDesignComments, SESSION_COOKIE } from "@/server/auth/bff";

import { ExportCsvButton } from "../export-csv-button";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].workspace.design.commentWorkspace;
  return { title: copy.metadataTitle, description: copy.accessDescription };
}

type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ cursor?: string | string[]; drawingId?: string | string[] }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.design.commentWorkspace;
  const { projectId } = await params;
  const query = await searchParams;
  const cursor = typeof query.cursor === "string" ? query.cursor : null;
  const drawingId = typeof query.drawingId === "string" && UUID.test(query.drawingId) ? query.drawingId : null;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  locale = await projectDashboardLocale(handle, projectId, locale);
  copy = dashboardMessages[locale].workspace.design.commentWorkspace;
  if (!handle) redirect("/auth/v2/login");

  const result = await projectDesignComments(handle, projectId, cursor, 25);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.inboxTitle}
        description={
          <>
            {copy.project} <bdi dir="ltr">{projectId}</bdi>
            {drawingId ? <span className="mt-1 block">{copy.filteredDrawingBefore}<bdi dir="ltr">{drawingId}</bdi>{copy.filteredDrawingAfter}</span> : null}
          </>
        }
        actions={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design`}>{copy.drawingRegister}</Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{copy.inboxHeading}</CardTitle>
            <Badge variant="secondary">{copy.accessBadge}</Badge>
          </div>
          <CardDescription>{copy.accessDescription}</CardDescription>
          <div className="flex flex-wrap items-start gap-2 pt-2">
            {/* Export and print only for people who can read the list (owner decision 2026-12-09). */}
            {result.status === "ready" ? (
              <>
                <ExportCsvButton locale={locale} projectId={projectId} list="comments" />
                <Button asChild variant="outline" size="sm">
                  <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments/print`}>
                    {dashboardMessages[locale].designExports.openPrint}
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <InboxContent locale={locale} projectId={projectId} drawingId={drawingId} result={result} />
          {result.status === "ready" && result.nextCursor ? (
            <div className="mt-4 flex justify-end border-t pt-4">
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments?${drawingId ? `drawingId=${encodeURIComponent(drawingId)}&` : ""}cursor=${encodeURIComponent(result.nextCursor)}`}
                >
                  {copy.nextPage}
                </Link>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </PageFrame>
  );
}

function humanize(value: string) {
  return value.replaceAll("-", " ").replaceAll("_", " ");
}

function localizedValue(map: Record<string, string>, value: string) {
  return map[value] ?? humanize(value);
}

function InboxContent({
  locale,
  projectId,
  drawingId,
  result,
}: {
  locale: DashboardLocale;
  projectId: string;
  drawingId: string | null;
  result: Awaited<ReturnType<typeof projectDesignComments>>;
}) {
  const copy = dashboardMessages[locale].workspace.design.commentWorkspace;
  if (result.status === "inaccessible") {
    return <p className="text-muted-foreground text-sm" role="status">{copy.inaccessible}</p>;
  }
  if (result.status !== "ready") {
    return <p className="text-muted-foreground text-sm" role="status">{copy.loadFailed}</p>;
  }
  const comments = result.comments.filter(
    (comment): comment is NonNullable<typeof comment> & { id: string } =>
      comment !== null && typeof comment.id === "string" && comment.id.length > 0,
  );
  const visibleComments = drawingId ? comments.filter((comment) => comment.drawingId === drawingId) : comments;
  if (visibleComments.length === 0) {
    return <p className="text-muted-foreground text-sm" role="status">{drawingId ? (result.nextCursor ? copy.noDrawingMatchesOnPage : copy.noDrawingComments) : copy.empty}</p>;
  }
  const numberLocale = locale === "ar" ? "ar-EG" : "en-GB";

  return (
    <div className="divide-y">
      {visibleComments.map((comment) => (
        <Link
          className="hover:bg-muted/30 flex flex-col gap-3 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between sm:px-3"
          href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments/${encodeURIComponent(comment.id)}`}
          key={comment.id}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <bdi className="font-medium" dir="ltr">{comment.drawingNumber}</bdi>
              <Badge variant={comment.classification === "major" ? "destructive" : "secondary"}>
                {localizedValue(copy.classification, comment.classification)}
              </Badge>
              <Badge variant="outline">{localizedValue(copy.states, comment.state)}</Badge>
            </div>
            <p className="text-muted-foreground line-clamp-2 text-sm" dir="auto">{comment.text}</p>
            <p className="text-muted-foreground text-xs">
              {localizedValue(copy.disciplines, comment.discipline)} · {comment.viewerSide === "workspace" || comment.viewerSide === null
                ? copy.workspaceAccess
                : interpolate(copy.assignedTo, { side: localizedValue(copy.viewerSides, comment.viewerSide) })} ·{" "}
              {copy.revision} <bdi dir="ltr">{comment.revisionId}</bdi>
            </p>
          </div>
          <span className="text-muted-foreground shrink-0 text-xs">
            {interpolate(copy.recordVersion, { version: new Intl.NumberFormat(numberLocale).format(comment.recordVersion) })}
          </span>
        </Link>
      ))}
    </div>
  );
}

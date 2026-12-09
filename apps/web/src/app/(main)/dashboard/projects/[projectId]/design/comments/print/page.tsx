import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, projectDesignComments, SESSION_COOKIE } from "@/server/auth/bff";
import { permittedProjectLabel } from "@/server/auth/project-label";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { csvDateTime } from "../../design-exports.mjs";
import { type PrintableComment, PrintableCommentRegister } from "./printable-comment-register";

type Props = { params: Promise<{ projectId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Read 100 at a time; a printout stops at 2,000 comments and says so.
const MAX_PAGES = 20;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].designExports.print;
  return { title: copy.metadataTitle, description: copy.description };
}

/** Stitch M7 "comment register PDF": every comment the reader can see, printed or saved as PDF by the browser. */
export default async function Page({ params }: Props) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  // A design consultant may read the comments but not the project's details record: use defaults then.
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  const projectLabel =
    project.status === "ready"
      ? project.project.label
      : ((await permittedProjectLabel(handle, projectId)) ?? projectId.slice(0, 8));

  const exportsCopy = dashboardMessages[locale].designExports;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;
  const comments: PrintableComment[] = [];
  let cursor: string | null = null;
  let truncatedAt: number | null = null;
  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES) {
      truncatedAt = comments.length;
      break;
    }
    const result = await projectDesignComments(handle, projectId, cursor, 100);
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    if (result.status !== "ready") return <Unavailable locale={locale} />;
    for (const comment of result.comments) {
      comments.push({
        id: comment.id,
        drawingNumber: comment.drawingNumber,
        discipline: disciplines[comment.discipline],
        classification: exportsCopy.classifications[comment.classification],
        state: exportsCopy.commentStates[comment.state],
        text: comment.text,
        recorded: csvDateTime(comment.recordedAt, timeZone),
      });
    }
    if (result.nextCursor === null) break;
    cursor = result.nextCursor;
  }

  const copy = exportsCopy.print;
  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
              {copy.backToComments}
            </Link>
          </Button>
        }
      />
      <PrintableCommentRegister
        locale={locale}
        projectId={projectId}
        projectLabel={projectLabel}
        printedOn={csvDateTime(new Date().toISOString(), timeZone)}
        comments={comments}
        truncatedAt={truncatedAt}
      />
    </PageFrame>
  );
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].designExports.print;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}

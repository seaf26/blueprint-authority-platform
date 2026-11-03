import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDesignDrawings, projectDesignTenderReadiness, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { DisciplineReadiness } from "./discipline-readiness";

export const metadata: Metadata = {
  title: "Design drawing register | Blueprint Authority",
  description: "Registered drawing metadata for a permitted project.",
};

type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.design;
  const { projectId } = await params;
  const query = await searchParams;
  const scopeQuery =
    query.phase === "Design" && typeof query.design_discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(query.design_discipline)}`
      : "";
  if (!handle) redirect("/auth/v2/login");

  const [result, readiness] = await Promise.all([
    projectDesignDrawings(handle, projectId),
    projectDesignTenderReadiness(handle, projectId),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (readiness.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={interpolate(copy.projectReference, { projectId })}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}${scopeQuery}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{copy.registeredDrawings}</CardTitle>
          <CardDescription>{copy.registeredDrawingsDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <DrawingListContent locale={locale} result={result} projectId={projectId} scopeQuery={scopeQuery} />
        </CardContent>
      </Card>

      <DisciplineReadiness projectId={projectId} result={readiness} />

      <Card>
        <CardHeader>
          <CardTitle>{copy.transmittalReview}</CardTitle>
          <CardDescription>{copy.transmittalReviewDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/review${scopeQuery}`}>
              {copy.openReviewWorkspace}
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.reviewComments}</CardTitle>
          <CardDescription>{copy.reviewCommentsDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
              {copy.openCommentInbox}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function DrawingListContent({
  locale,
  result,
  projectId,
  scopeQuery,
}: {
  locale: DashboardLocale;
  result: Awaited<ReturnType<typeof projectDesignDrawings>>;
  projectId: string;
  scopeQuery: string;
}) {
  const copy = dashboardMessages[locale].workspace.design;
  if (result.status === "unauthenticated") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.sessionExpired}
      </p>
    );
  }
  if (result.status === "inaccessible") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.unavailable}
      </p>
    );
  }
  if (result.status === "unavailable") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.loadFailed}
      </p>
    );
  }
  if (result.drawings.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="font-medium">{copy.emptyTitle}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {copy.emptyDescription}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-start">
            <th className="py-3 pe-4 font-medium">{copy.table.number}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.title}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.discipline}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.type}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.scale}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.state}</th>
            <th className="py-3 font-medium">{copy.table.record}</th>
          </tr>
        </thead>
        <tbody>
          {result.drawings.map((drawing) => (
            <tr className="border-b last:border-0" key={drawing.id}>
              <td className="py-3 pe-4 font-medium">
                <Link
                  className="underline-offset-4 hover:underline"
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawing.id)}/revisions${scopeQuery}`}
                >
                  {drawing.drawingNumber}
                </Link>
              </td>
              <td className="py-3 pe-4">{drawing.title}</td>
              <td className="py-3 pe-4 capitalize">{drawing.discipline.replaceAll("-", " ")}</td>
              <td className="py-3 pe-4">{drawing.drawingType}</td>
              <td className="py-3 pe-4">{drawing.scale ?? "—"}</td>
              <td className="py-3 pe-4">
                <Badge variant="secondary">{drawing.status}</Badge>
              </td>
              <td className="py-3">v{drawing.recordVersion}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

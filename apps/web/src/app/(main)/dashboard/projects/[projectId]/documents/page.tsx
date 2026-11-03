import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, projectDocuments, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { ProjectDocumentRegister } from "./project-document-register";

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.documents;
  const { projectId } = await params;
  if (!handle) redirect("/auth/v2/login");
  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    projectDocuments(handle, projectId),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={
          project.status === "ready"
            ? project.project.label
            : interpolate(copy.projectReference, { projectId })
        }
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
              {copy.action}
            </Link>
          </Button>
        }
      />
      {result.status === "ready" ? (
        <ProjectDocumentRegister projectId={projectId} documents={result.documents} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              {result.status === "inaccessible" ? copy.unavailable : copy.loadFailed}
            </CardTitle>
            <CardDescription>
              {copy.managementNotice}
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

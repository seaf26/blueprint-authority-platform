import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { BoqSheetsWorkspace } from "./boq-sheets-workspace";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }): Promise<Metadata> {
  const [cookieStore, { projectId }] = await Promise.all([cookies(), params]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = await projectDashboardLocale(
    handle,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  return { title: `${boqSheetCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Spec 358: the BOQ sheet builder has its own page; the tender form only chooses or uploads a BOQ file. */
export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const { projectId } = await params;
  if (!handle) redirect("/auth/v2/login");
  const locale = await projectDashboardLocale(
    handle,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const copy = boqSheetCopy[locale];
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}`;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        locale={locale}
        title={copy.pageTitle}
        meta={project.status === "ready" ? <bdi dir="auto">{project.project.label}</bdi> : null}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`${base}/tenders/new`}>{copy.backToTender}</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href={`${base}/tenders`}>{copy.allTenders}</Link>
            </Button>
          </div>
        }
      />
      <p className="text-muted-foreground max-w-3xl text-sm">{copy.pageDescription}</p>
      {project.status === "ready" ? (
        <BoqSheetsWorkspace projectId={projectId} locale={locale} />
      ) : (
        <p className="rounded-md border border-dashed p-4 text-sm">{copy.pageDenied}</p>
      )}
    </div>
  );
}

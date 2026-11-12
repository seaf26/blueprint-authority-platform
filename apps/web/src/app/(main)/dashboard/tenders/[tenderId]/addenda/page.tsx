import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { permittedProjectDetails, SESSION_COOKIE, tenderAddendumWorkspace } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { ProjectDocumentFilePreview } from "../documents/private-file-preview";
import { TenderAddendumActions } from "./tender-addendum-actions";

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await tenderAddendumWorkspace(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.workspace.projectId);
      if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
    }
  }
  const copy = dashboardMessages[locale].workspace.documents;
  return { title: `${copy.addendaTitle} | Blueprint Authority`, description: copy.addendaDescription };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.documents;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderAddendumWorkspace(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <Card>
          <CardHeader>
            <CardTitle>{copy.addendaUnavailable}</CardTitle>
            <CardDescription>{result.status === "denied" ? copy.addendaDenied : copy.addendaLoadFailed}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  const { workspace } = result;
  const project = await permittedProjectDetails(handle, workspace.projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[locale].workspace.documents;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader locale={locale} title={copy.addendaTitle} description={copy.addendaDescription} />
      <Card>
        <CardHeader>
          <CardTitle>{copy.currentTenderDocuments}</CardTitle>
          <CardDescription>{copy.currentTenderDocumentsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {workspace.currentDocuments.length ? (
            workspace.currentDocuments.map((document) => (
              <div key={document.projectDocumentId} className="grid gap-3 rounded-md border p-3 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">
                    {document.title} · {copy[
                      document.kind === "boq"
                        ? "addendaKindBoq"
                        : document.kind === "conditions"
                          ? "addendaKindConditions"
                          : "addendaKindSpecifications"
                    ]}
                  </div>
                  <div className="text-muted-foreground">
                    v{document.version} · <span dir="auto" className="break-all">{document.filename}</span>
                  </div>
                  <details className="text-muted-foreground text-xs">
                    <summary className="w-fit cursor-pointer">{copy.addendaFileReference}</summary>
                    <code className="mt-1 block break-all" dir="ltr">{document.fileVersionId}</code>
                  </details>
                </div>
                <ProjectDocumentFilePreview
                  key={document.fileVersionId}
                  businessVersion={document.version}
                  copy={{
                    closePreview: copy.addendaClosePreview,
                    download: copy.addendaDownloadExactFile,
                    previewFailed: copy.addendaPreviewFailed,
                    previewFile: copy.addendaPreviewFile,
                    previewLoading: copy.addendaPreviewLoading,
                    previewTitle: copy.addendaPreviewTitle,
                    previewUnsupported: copy.addendaPreviewUnsupported,
                  }}
                  documentId={document.projectDocumentId}
                  fileLabel={document.title}
                  fileVersionId={document.fileVersionId}
                  locale={locale}
                  projectId={workspace.projectId}
                />
              </div>
            ))
          ) : (
            <p className="text-muted-foreground text-sm">{copy.noCurrentTenderDocuments}</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.addendaHistoryTitle}</CardTitle>
          <CardDescription>{copy.addendaHistoryDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {workspace.publishedAddenda.length ? (
            <ol className="space-y-2">
              {workspace.publishedAddenda.map((addendum) => (
                <li key={addendum.number} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <span className="font-medium" dir="auto">{interpolate(copy.addendaHistoryItem, { number: addendum.number, version: addendum.businessVersion })}</span>
                  {addendum.supersedesNumber !== null ? (
                    <span className="text-muted-foreground">
                      {copy.supersedesAddendum.split("{number}")[0]}
                      <bdi dir="ltr">{new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(addendum.supersedesNumber)}</bdi>
                      {copy.supersedesAddendum.split("{number}")[1]}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">{copy.addendaHistoryEmpty}</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.scopeChangesTitle}</CardTitle>
          <CardDescription>{copy.scopeChangesDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {workspace.pendingScopeChanges.length ? (
            <TenderAddendumActions tenderId={tenderId} workspace={workspace} locale={locale} />
          ) : (
            <p className="text-muted-foreground text-sm">{copy.noScopeChanges}</p>
          )}
        </CardContent>
      </Card>
      {workspace.bidDeadline ? (
        <p className="text-muted-foreground text-xs">
          {interpolate(copy.addendaBidDeadline, {
            date: formatProjectDateTime(workspace.bidDeadline, locale, timeZone),
          })}
        </p>
      ) : null}
    </div>
  );
}

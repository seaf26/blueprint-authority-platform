import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  contractFieldDocuments,
  contractFieldDocumentHistory,
  contractSiteHandover,
  contractSiteHandoverEligibleSigners,
  currentCustomer,
  permittedProjectDetails,
  siteTeamContractSummary,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { SiteNotesPanel } from "../../../../../_components/site-notes-panel";
import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { OpenFieldDrawingButton } from "../../../../../site/drawing-markup/field-drawing-viewer";
import { KeepFieldDrawingsButton } from "../../../../../site/site-drawings-on-phone";
import { SiteEvidencePreview } from "../../../../../site/site-evidence-preview";
import { SiteHandoverPanel } from "./site-handover-panel";
import { projectTimeZone } from "@/server/project-time-zone";

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatNumber(value: number, locale: "en" | "ar") {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(value);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  const copy = dashboardMessages[locale].workspace.handover;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.handover;
  if (!UUID.test(projectId) || !UUID.test(contractId))
    return <HandoverStatus locale={locale} title={copy.contractUnavailable} detail={copy.invalidContract} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  copy = dashboardMessages[locale].workspace.handover;
  if (!handle) redirect("/auth/v2/login");

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = await projectTimeZone(handle, projectId, project.status === "ready" ? project.project.settings.timezone : null);
  copy = dashboardMessages[locale].workspace.handover;

  // Read the contract itself (not the project's contract list): Contractor site staff hold a role on the contract
  // only, and the project list is closed to them. The API checks the account's access to this exact contract.
  const summary = await siteTeamContractSummary(handle, contractId);
  if (summary.status === "unauthenticated") redirect("/auth/v2/login");
  const contract = summary.status === "ready" ? summary.contract : null;
  if (!contract)
    return (
      <HandoverStatus
        locale={locale}
        title={copy.contractUnavailable}
        detail={copy.unavailableContract}
      />
    );
  const [result, customer, eligibleSigners, fieldDocuments, fieldDocumentHistory] = await Promise.all([
    contractSiteHandover(handle, contractId),
    currentCustomer(handle),
    contractSiteHandoverEligibleSigners(handle, contractId),
    contractFieldDocuments(handle, contractId),
    contractFieldDocumentHistory(handle, contractId),
  ]);
  if (
    result.status === "unauthenticated" ||
    customer.status === "unauthenticated" ||
    eligibleSigners.status === "unauthenticated" ||
    fieldDocuments.status === "unauthenticated" ||
    fieldDocumentHistory.status === "unauthenticated"
  )
    redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <HandoverStatus
        locale={locale}
        title={copy.loadFailed}
        detail={copy.loadFailedDescription}
      />
    );

  const accountId = customer.status === "ready" ? customer.customer.id : null;
  const handover = result.handover;
  const previewCopy = dashboardMessages[locale].siteInspection;
  let signerRole: string | null = null;
  if (handover && accountId === handover.designatedOwnerProjectManagerId) signerRole = "owner-project-manager";
  else if (handover && accountId === handover.designatedContractorSiteManagerId) signerRole = "contractor-site-manager";
  else if (handover && accountId === handover.designatedResidentEngineerId) signerRole = "execution-resident-engineer";

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        title={dashboardMessages[locale].workspace.handover.title}
        description={dashboardMessages[locale].workspace.handover.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />
      <SiteHandoverPanel
        result={result}
        signerRole={signerRole}
        contractId={contractId}
        contractBusinessVersion={contract.businessVersion}
        eligibleSigners={eligibleSigners.status === "ready" ? eligibleSigners.signers : null}
        locale={locale}
        timeZone={timeZone}
        copy={copy.panel}
      />
      <Card>
        <CardHeader>
          <CardTitle>{copy.fieldDrawings}</CardTitle>
          <CardDescription>{copy.fieldDrawingsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {fieldDocuments.status === "ready" ? (
            <KeepFieldDrawingsButton
              locale={locale}
              contractId={contractId}
              drawings={fieldDocuments.documents.map((document) => ({
                shopDrawingId: document.shopDrawingId,
                fileVersionId: document.fileVersionId,
                label: `${document.discipline} · v${document.shopDrawingBusinessVersion}`,
              }))}
            />
          ) : null}
          {fieldDocuments.status === "ready" && fieldDocuments.documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noFieldDrawings}</p>
          ) : null}
          {fieldDocuments.status === "ready"
            ? fieldDocuments.documents.map((document) => {
                const drawingToken = copy.fieldDrawing.indexOf("{discipline}");
                const drawingPrefix = copy.fieldDrawing.slice(0, drawingToken);
                const drawingSuffix = copy.fieldDrawing.slice(drawingToken + "{discipline}".length);
                const revisionToken = copy.fieldRevision.indexOf("{file}");
                const revisionPrefix = copy.fieldRevision.slice(0, revisionToken);
                const revisionSuffix = copy.fieldRevision.slice(revisionToken + "{file}".length);
                const shopVersion = formatNumber(document.shopDrawingBusinessVersion, locale);
                const designVersion = formatNumber(document.designRevisionBusinessVersion, locale);
                return (
                  <div key={document.shopDrawingId} className="rounded-md border p-3 text-sm">
                    <p className="font-medium">
                      {interpolate(drawingPrefix, { version: shopVersion })}
                      <bdi dir="auto">{document.discipline}</bdi>
                      {interpolate(drawingSuffix, { version: shopVersion })}
                    </p>
                    <div className="text-muted-foreground space-y-2 text-xs">
                      <p>
                        {interpolate(revisionPrefix, { version: designVersion })}
                        <bdi dir="ltr">{document.fileVersionId.slice(0, 8)}</bdi>
                        {interpolate(revisionSuffix, { version: designVersion })}
                      </p>
                      <OpenFieldDrawingButton
                        locale={locale}
                        contractId={contractId}
                        shopDrawingId={document.shopDrawingId}
                        fileVersionId={document.fileVersionId}
                        label={`${document.discipline} · v${document.shopDrawingBusinessVersion}`}
                      />
                      <SiteEvidencePreview
                        closeLabel={previewCopy.closePreview}
                        downloadLabel={previewCopy.openOrDownloadFile}
                        failedLabel={previewCopy.previewFailed}
                        href={`/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(document.shopDrawingId)}/content`}
                        label={interpolate(copy.fieldRevision, { version: designVersion, file: document.fileVersionId.slice(0, 8) })}
                        loadingLabel={previewCopy.previewLoading}
                        previewLabel={previewCopy.previewFile}
                        unsupportedLabel={previewCopy.previewUnsupported}
                      />
                    </div>
                    <div className="mt-2">
                      <SiteNotesPanel
                        baseUrl={`/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(document.shopDrawingId)}/site-notes`}
                        dirtyKey={`field-drawing-site-note-${document.shopDrawingId}`}
                        copy={dashboardMessages[locale].workspace.design.revisionHistory.siteNotes}
                      />
                    </div>
                  </div>
                );
              })
            : null}
          {fieldDocuments.status === "denied" ? (
            <p className="text-muted-foreground text-sm">{copy.fieldDocumentsDenied}</p>
          ) : null}
          {fieldDocuments.status !== "ready" && fieldDocuments.status !== "denied" ? (
            <p className="text-muted-foreground text-sm">
              {copy.fieldDocumentsUnavailable}
            </p>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.fieldHistoryTitle}</CardTitle>
          <CardDescription>{copy.fieldHistoryDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {fieldDocumentHistory.status === "ready" && fieldDocumentHistory.documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.fieldHistoryEmpty}</p>
          ) : null}
          {fieldDocumentHistory.status === "ready"
            ? fieldDocumentHistory.documents.map((document) => (
                <article key={`${document.shopDrawingId}:${document.shopDrawingBusinessVersion}`} className="rounded-md border p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-medium">
                        <bdi dir="auto">{document.discipline}</bdi> · {interpolate(copy.fieldHistoryShopRevision, { version: formatNumber(document.shopDrawingBusinessVersion, locale) })}
                      </p>
                      <p className="text-muted-foreground">
                        {interpolate(copy.fieldHistoryDesignRevision, { version: formatNumber(document.designRevisionBusinessVersion, locale) })}
                      </p>
                      <p>
                        <span className="font-medium">{copy.fieldHistoryReason}:</span> {copy.fieldHistoryReasons[document.reason]}
                      </p>
                    </div>
                    <span className="rounded-full border px-2.5 py-1 text-xs font-medium">{copy.fieldHistoryNotForSiteUse}</span>
                  </div>
                  <details className="text-muted-foreground mt-3 text-xs">
                    <summary className="w-fit cursor-pointer">{copy.fieldHistoryTechnicalReferences}</summary>
                    <div className="mt-2 grid gap-1">
                      <code dir="ltr" className="break-all">{document.shopDrawingId} · v{formatNumber(document.shopDrawingBusinessVersion, locale)}</code>
                      <code dir="ltr" className="break-all">{document.designRevisionId} · v{formatNumber(document.designRevisionBusinessVersion, locale)}</code>
                      <code dir="ltr" className="break-all">{document.fileVersionId}</code>
                    </div>
                  </details>
                </article>
              ))
            : <p className="text-muted-foreground text-sm">{fieldDocumentHistory.status === "denied" ? copy.fieldHistoryDenied : copy.fieldHistoryUnavailable}</p>}
        </CardContent>
      </Card>
    </PageFrame>
  );
}

function HandoverStatus({ locale, title, detail }: { locale: "en" | "ar"; title: string; detail: string }) {
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
      <Button asChild variant="outline">
        <Link href="/dashboard/projects">{dashboardMessages[locale].workspace.projectOverview.action}</Link>
      </Button>
    </div>
  );
}

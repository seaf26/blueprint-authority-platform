import { ShortRef } from "@/components/short-ref";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { consultantSlaPenaltyCandidates, milestoneDateVarianceSources, ncrResponseDeadlineCandidates, shopDrawingRejectionCandidates, permittedProjectDetails, projectContracts, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { SiteEvidencePreview } from "../../../../../site/site-evidence-preview";
import { projectTimeZone } from "@/server/project-time-zone";

type Props = {
  params: Promise<{ projectId: string; contractId: string }>;
  searchParams: Promise<{ page?: string; ncrPage?: string; milestonePage?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  const copy = dashboardMessages[locale].workspace.penaltyCandidates;
  return { title: copy.title, description: copy.description };
}

function formatDate(value: string | null, locale: "en" | "ar", timeZone: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

function formatNumber(value: number, locale: "en" | "ar") {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 4 }).format(value);
}

function formatCalendarDate(value: string, locale: "en" | "ar") {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(`${value}T12:00:00Z`));
}

export default async function Page({ params, searchParams }: Props) {
  const [{ projectId, contractId }, query, cookieStore] = await Promise.all([params, searchParams, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const projectResult = await permittedProjectDetails(handle, projectId);
  if (projectResult.status === "unauthenticated") redirect("/auth/v2/login");
  if (projectResult.status === "ready") locale = projectResult.project.settings.uiLocale ?? locale;
  const timeZone = await projectTimeZone(handle, projectId, projectResult.status === "ready" ? projectResult.project.settings.timezone : null);
  const copy = dashboardMessages[locale].workspace.penaltyCandidates;
  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  if (contracts.status !== "ready" || !contracts.contracts.some((contract) => contract.id === contractId && contract.state === "Active")) {
    return <Status locale={locale} status="inaccessible" projectId={projectId} contractId={contractId} />;
  }

  const parsedPage = query.page === undefined ? 1 : Number(query.page);
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 && parsedPage <= 100000 ? parsedPage : 1;
  const parsedNcrPage = query.ncrPage === undefined ? 1 : Number(query.ncrPage);
  const ncrPage = Number.isSafeInteger(parsedNcrPage) && parsedNcrPage > 0 && parsedNcrPage <= 100000 ? parsedNcrPage : 1;
  const parsedMilestonePage = query.milestonePage === undefined ? 1 : Number(query.milestonePage);
  const milestonePage = Number.isSafeInteger(parsedMilestonePage) && parsedMilestonePage > 0 && parsedMilestonePage <= 100000 ? parsedMilestonePage : 1;
  const [result, ncrResult, shopResult, milestoneResult] = await Promise.all([
    consultantSlaPenaltyCandidates(handle, contractId, page),
    ncrResponseDeadlineCandidates(handle, contractId, ncrPage),
    shopDrawingRejectionCandidates(handle, contractId),
    milestoneDateVarianceSources(handle, contractId, milestonePage),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (ncrResult.status === "unauthenticated") redirect("/auth/v2/login");
  if (shopResult.status === "unauthenticated") redirect("/auth/v2/login");
  if (milestoneResult.status === "unauthenticated") redirect("/auth/v2/login");
  const previewCopy = dashboardMessages[locale].siteInspection;
  const backHref = `/dashboard/projects/${encodeURIComponent(projectId)}`;
  const pageHref = (nextPage: number) =>
    `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/penalty-candidates?page=${nextPage}${ncrPage > 1 ? `&ncrPage=${ncrPage}` : ""}${milestonePage > 1 ? `&milestonePage=${milestonePage}` : ""}`;
  const ncrPageHref = (nextPage: number) =>
    `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/penalty-candidates?${page > 1 ? `page=${page}&` : ""}ncrPage=${nextPage}${milestonePage > 1 ? `&milestonePage=${milestonePage}` : ""}`;
  const milestonePageHref = (nextPage: number) =>
    `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/penalty-candidates?milestonePage=${nextPage}${page > 1 ? `&page=${page}` : ""}${ncrPage > 1 ? `&ncrPage=${ncrPage}` : ""}`;

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={copy.description}
        action={<Button asChild variant="outline"><Link href={backHref}>{dashboardMessages[locale].workspace.projectOverview.action}</Link></Button>}
      />
      <Card>
        <CardDescription role="note" className="p-5 text-sm leading-6">{copy.boundary}</CardDescription>
      </Card>
      {result.status !== "ready" ? (
        <Status locale={locale} status={result.status === "denied" ? "denied" : result.status === "inaccessible" ? "inaccessible" : "unavailable"} projectId={projectId} contractId={contractId} />
      ) : result.items.length === 0 ? (
        <Card><CardContent className="pt-6"><p className="text-muted-foreground text-sm">{copy.empty}</p></CardContent></Card>
      ) : (
        <>
          <ol className="space-y-4">
            {result.items.map((item) => (
              <li key={item.source_ref.recordId}>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <CardTitle className="text-base">
                        {copy.inspection} <bdi dir="auto">{item.inspection_number ?? item.inspection_ref.recordId}</bdi>
                      </CardTitle>
                      <Badge variant={item.status === "pending-review" ? "secondary" : "outline"}>
                        {item.status === "pending-review" ? copy.pendingReview : copy.awaitingRules}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <Fact label={copy.recordedAt} value={formatDate(item.recorded_at, locale, timeZone)} />
                      <Fact label={copy.originalDueAt} value={formatDate(item.original_due_at, locale, timeZone)} />
                      <Fact label={copy.adjustedDueAt} value={formatDate(item.adjusted_due_at, locale, timeZone)} />
                      <Fact label={copy.escalationDueAt} value={formatDate(item.escalation_due_at, locale, timeZone)} />
                      <Fact label={copy.elapsedAtBreach} value={formatNumber(item.elapsed_hours_at_breach, locale)} />
                      <Fact label={copy.outageExtension} value={formatNumber(item.verified_outage_hours, locale)} />
                      <Fact label={copy.responseGrade} value={item.response_grade ?? "—"} />
                      <Fact label={copy.responseAt} value={item.response_at ? formatDate(item.response_at, locale, timeZone) : copy.noGradeYet} />
                      <Fact label={copy.elapsedUntilResponse} value={item.elapsed_hours_until_response === null ? "—" : formatNumber(item.elapsed_hours_until_response, locale)} />
                    </dl>
                    <div className="border-t pt-3">
                      <p className="text-muted-foreground">{copy.rulesSource}</p>
                      {item.penalty_rules_ref ? (
                        <div className="mt-1 space-y-2">
                          <p className="font-medium" dir="ltr">
                            <bdi>{item.penalty_rules_ref.recordType}</bdi> · <ShortRef id={item.penalty_rules_ref.recordId} /> · v{item.penalty_rules_ref.businessVersion} · <ShortRef id={item.penalty_rules_ref.fileVersionId} />
                          </p>
                          <SiteEvidencePreview
                            closeLabel={previewCopy.closePreview}
                            downloadLabel={previewCopy.openOrDownloadFile}
                            failedLabel={previewCopy.previewFailed}
                            href={`/api/contracts/${encodeURIComponent(contractId)}/penalty-rules/${encodeURIComponent(item.penalty_rules_ref.fileVersionId)}/content`}
                            label={item.penalty_rules_ref.fileVersionId}
                            loadingLabel={previewCopy.previewLoading}
                            previewLabel={previewCopy.previewFile}
                            unsupportedLabel={previewCopy.previewUnsupported}
                          />
                        </div>
                      ) : <p className="mt-1">{copy.noRulesSource}</p>}
                      <p className="mt-3 text-xs text-muted-foreground">
                        {copy.sourceOnly}: <ShortRef id={item.source_ref.recordId} /> · v{item.source_ref.businessVersion}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
          <nav aria-label={copy.title} className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground text-sm">{interpolate(copy.page, { page: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(result.page) })}</span>
            <div className="flex gap-2">
              {result.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={pageHref(result.page - 1)}>{copy.previous}</Link></Button> : null}
              {result.hasMore ? <Button asChild variant="outline" size="sm"><Link href={pageHref(result.page + 1)}>{copy.next}</Link></Button> : null}
            </div>
          </nav>
        </>
      )}
      <section aria-labelledby="ncr-deadlines-title" className="flex flex-col gap-4">
        <div>
          <h2 id="ncr-deadlines-title" className="text-xl font-semibold">{copy.ncrTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{copy.ncrDescription}</p>
        </div>
        {ncrResult.status !== "ready" ? (
          <Status locale={locale} status={ncrResult.status === "denied" ? "denied" : ncrResult.status === "inaccessible" ? "inaccessible" : "unavailable"} projectId={projectId} contractId={contractId} />
        ) : ncrResult.items.length === 0 ? (
          <Card><CardContent className="pt-6"><p className="text-muted-foreground text-sm">{copy.ncrEmpty}</p></CardContent></Card>
        ) : (
          <>
            <ol className="space-y-4">
              {ncrResult.items.map((item) => (
                <li key={`${item.ncr_ref.recordId}:${item.ncr_ref.businessVersion}`}>
                  <Card>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <CardTitle className="text-base">{copy.ncrLabel} <ShortRef id={item.ncr_ref.recordId} /></CardTitle>
                        <Badge variant={item.response_was_timely ? "secondary" : "outline"}>
                          {item.response_was_timely ? copy.ncrOnTime : copy.ncrLate}
                        </Badge>
                      </div>
                      <CardDescription>{copy.ncrAwaitingRule}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      <dl className="grid gap-3 sm:grid-cols-2">
                        <Fact label={copy.ncrOriginalDeadline} value={formatDate(item.deadline_at, locale, timeZone)} />
                        <Fact label={copy.ncrCurrentDeadline} value={formatDate(item.current_deadline_at, locale, timeZone)} />
                        <Fact label={copy.ncrFirstResponse} value={item.first_response_submitted_at ? formatDate(item.first_response_submitted_at, locale, timeZone) : copy.ncrNoResponse} />
                        {item.first_response_effective_deadline_at ? <Fact label={copy.ncrEffectiveDeadline} value={formatDate(item.first_response_effective_deadline_at, locale, timeZone)} /> : null}
                        <Fact label={copy.ncrElapsed} value={formatNumber(item.elapsed_seconds_after_deadline, locale)} />
                      </dl>
                      {item.deadline_revisions.length ? (
                        <div className="border-t pt-3">
                          <h3 className="font-medium">{copy.ncrDeadlineHistory}</h3>
                          <ol className="mt-2 space-y-2">
                            {item.deadline_revisions.map((revision) => (
                              <li key={`${revision.revision_ref.recordId}:${revision.revision_ref.businessVersion}`} className="rounded-md bg-muted/40 p-3">
                                <p>{formatDate(revision.previous_deadline_at, locale, timeZone)} → {formatDate(revision.revised_deadline_at, locale, timeZone)}</p>
                                <p className="mt-1 text-muted-foreground">{copy.ncrReason}: <bdi dir="auto">{revision.reason}</bdi></p>
                                <p className="mt-1 text-xs text-muted-foreground">{copy.ncrChangedBy}: <bdi dir="ltr">{revision.authority_role}</bdi> · <ShortRef id={revision.decided_by_customer_account_id} /> · {formatDate(revision.decided_at, locale, timeZone)}</p>
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                      {item.response_history.length ? (
                        <div className="border-t pt-3">
                          <h3 className="font-medium">{copy.ncrResponseHistory}</h3>
                          <ol className="mt-2 space-y-1 text-xs text-muted-foreground">
                            {item.response_history.map((response) => (
                              <li key={`${response.response_ref.recordId}:${response.response_ref.businessVersion}`}>
                                <bdi dir="ltr">{response.response_ref.recordId}</bdi> · {formatDate(response.submitted_at, locale, timeZone)} · {copy.ncrEffectiveDeadline}: {formatDate(response.effective_deadline_at, locale, timeZone)} · {response.response_was_timely ? copy.ncrOnTime : copy.ncrLate}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                      <div className="border-t pt-3 text-xs text-muted-foreground">
                        <p>{copy.ncrSource}: <ShortRef id={item.ncr_ref.recordId} /> · v{item.ncr_ref.businessVersion}</p>
                        <Button asChild size="sm" variant="outline"><Link href={`/dashboard/site?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}&section=review#site-ncr-${encodeURIComponent(item.ncr_ref.recordId)}`}>{copy.openNcrRecord}</Link></Button>
                        {item.first_response_ref ? <p className="mt-1">{copy.ncrResponseSource}: <bdi dir="ltr">{item.first_response_ref.recordId}</bdi> · v{item.first_response_ref.businessVersion}</p> : null}
                        {item.issued_penalty_rules_ref ? (
                          <div className="mt-1 space-y-2">
                            <p>{copy.ncrRulesSource}: <bdi dir="ltr">{item.issued_penalty_rules_ref.fileVersionId}</bdi></p>
                            <SiteEvidencePreview
                              closeLabel={previewCopy.closePreview}
                              downloadLabel={previewCopy.openOrDownloadFile}
                              failedLabel={previewCopy.previewFailed}
                              href={`/api/contracts/${encodeURIComponent(contractId)}/penalty-rules/${encodeURIComponent(item.issued_penalty_rules_ref.fileVersionId)}/content`}
                              label={item.issued_penalty_rules_ref.fileVersionId}
                              loadingLabel={previewCopy.previewLoading}
                              previewLabel={previewCopy.previewFile}
                              unsupportedLabel={previewCopy.previewUnsupported}
                            />
                          </div>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ol>
            <nav aria-label={copy.ncrTitle} className="flex items-center justify-end gap-3">
              {ncrResult.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={ncrPageHref(ncrResult.page - 1)}>{copy.ncrPrevious}</Link></Button> : null}
              {ncrResult.hasMore ? <Button asChild variant="outline" size="sm"><Link href={ncrPageHref(ncrResult.page + 1)}>{copy.ncrNext}</Link></Button> : null}
            </nav>
          </>
        )}
      </section>
      <section aria-labelledby="shop-drawing-rejections-title" className="flex flex-col gap-4">
        <div>
          <h2 id="shop-drawing-rejections-title" className="text-xl font-semibold">{copy.shopTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{copy.shopDescription}</p>
        </div>
        {shopResult.status !== "ready" ? (
          <Status locale={locale} status={shopResult.status === "denied" ? "denied" : shopResult.status === "inaccessible" ? "inaccessible" : "unavailable"} projectId={projectId} contractId={contractId} showSlaLink={false} />
        ) : shopResult.items.length === 0 ? (
          <Card><CardContent className="pt-6"><p className="text-muted-foreground text-sm">{copy.shopEmpty}</p></CardContent></Card>
        ) : (
          <ol className="space-y-4">
            {shopResult.items.map((item) => (
              <li key={`${item.source_ref.recordId}:${item.source_ref.businessVersion}`}>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <CardTitle className="text-base">{item.drawing_number} · {item.title}</CardTitle>
                      <Badge variant="outline">{copy.shopAwaitingOwner}</Badge>
                    </div>
                    <CardDescription>{item.discipline} · {copy.shopRejection} {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.rejection_number)}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <p><span className="text-muted-foreground">{copy.shopDecision}: </span>{item.decision === "rejected" ? copy.shopRejected : copy.shopReviseAndResubmit}</p>
                    <p><span className="text-muted-foreground">{copy.shopReason}: </span><bdi dir="auto">{item.reason}</bdi></p>
                    <p><span className="text-muted-foreground">{copy.shopDecisionAt}: </span>{formatDate(item.decided_at, locale, timeZone)}</p>
                    <div className="border-t pt-3">
                      <h3 className="font-medium">{copy.shopHistory}</h3>
                      <ol className="mt-2 space-y-2">
                        {item.history.map((entry) => (
                          <li key={`${entry.source_ref.recordId}:${entry.source_ref.businessVersion}`} className="rounded-md bg-muted/40 p-3">
                            <p>{copy.shopRejection} {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(entry.rejection_number)} · {entry.decision === "rejected" ? copy.shopRejected : copy.shopReviseAndResubmit} · {formatDate(entry.decided_at, locale, timeZone)}</p>
                            <p className="mt-1 text-muted-foreground"><bdi dir="auto">{entry.reason}</bdi></p>
                            <p className="mt-1 text-xs text-muted-foreground">{copy.shopDrawingRef}: <bdi dir="ltr">{entry.drawing_ref.recordId}</bdi> · v{entry.drawing_ref.businessVersion}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{copy.sourceOnly}: <bdi dir="ltr">{entry.source_ref.recordId}</bdi> · v{entry.source_ref.businessVersion}</p>
                          </li>
                        ))}
                      </ol>
                    </div>
                    <div className="border-t pt-3 text-xs text-muted-foreground">
                      <p>{copy.rulesSource}</p>
                      {item.issued_penalty_rules_ref ? (
                        <div className="mt-1 space-y-2">
                          <p dir="ltr"><bdi>{item.issued_penalty_rules_ref.recordId}</bdi> · v{item.issued_penalty_rules_ref.businessVersion} · <bdi>{item.issued_penalty_rules_ref.fileVersionId}</bdi></p>
                          <SiteEvidencePreview closeLabel={previewCopy.closePreview} downloadLabel={previewCopy.openOrDownloadFile} failedLabel={previewCopy.previewFailed} href={`/api/contracts/${encodeURIComponent(contractId)}/penalty-rules/${encodeURIComponent(item.issued_penalty_rules_ref.fileVersionId)}/content`} label={item.issued_penalty_rules_ref.fileVersionId} loadingLabel={previewCopy.previewLoading} previewLabel={previewCopy.previewFile} unsupportedLabel={previewCopy.previewUnsupported} />
                        </div>
                      ) : <p className="mt-1">{copy.noRulesSource}</p>}
                      <p className="mt-3">{copy.sourceOnly}: <ShortRef id={item.source_ref.recordId} /> · v{item.source_ref.businessVersion}</p>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section aria-labelledby="milestone-variance-title" className="flex flex-col gap-4">
        <div>
          <h2 id="milestone-variance-title" className="text-xl font-semibold">{copy.milestoneTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{copy.milestoneDescription}</p>
        </div>
        {milestoneResult.status !== "ready" ? (
          <Status locale={locale} status={milestoneResult.status === "denied" ? "denied" : milestoneResult.status === "inaccessible" ? "inaccessible" : "unavailable"} projectId={projectId} contractId={contractId} showSlaLink={false} />
        ) : milestoneResult.items.length === 0 ? (
          <Card><CardContent className="pt-6"><p className="text-muted-foreground text-sm">{copy.milestoneEmpty}</p></CardContent></Card>
        ) : (
          <>
            <ol className="space-y-4">
              {milestoneResult.items.map((item) => (
                <li key={item.source_event_id}>
                  <Card>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <CardTitle className="text-base"><bdi dir="auto">{item.milestone_ref}</bdi></CardTitle>
                        <Badge variant="outline">{copy.milestoneSourceOnly}</Badge>
                      </div>
                      <CardDescription>{copy.milestoneActivity}: <bdi dir="auto">{item.activity_id}</bdi></CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      <dl className="grid gap-3 sm:grid-cols-2">
                        <Fact label={copy.milestonePlannedEnd} value={formatCalendarDate(item.planned_end, locale)} />
                        <Fact label={copy.milestoneReportedActualEnd} value={formatCalendarDate(item.reported_actual_end, locale)} />
                        <Fact label={copy.milestoneWeekEnding} value={formatCalendarDate(item.week_ending, locale)} />
                        <Fact label={copy.milestoneRecordedAt} value={formatDate(item.recorded_at, locale, timeZone)} />
                      </dl>
                      <p className="border-t pt-3 text-xs text-muted-foreground">{copy.milestoneNoLiability}</p>
                      <p className="text-xs text-muted-foreground">{copy.sourceOnly}: <bdi dir="ltr">{item.report_ref.recordId}</bdi> · v{item.report_ref.businessVersion} · {copy.milestoneProgramme}: <bdi dir="ltr">{item.programme_ref.recordId}</bdi> · v{item.programme_ref.businessVersion}</p>
                      <Button asChild size="sm" variant="outline"><Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/programme#weekly-report-${encodeURIComponent(item.report_ref.recordId)}`}>{copy.openSourceReport}</Link></Button>
                      {item.correction_of_report_id ? <p className="text-xs text-muted-foreground">{copy.milestoneCorrection}: <bdi dir="ltr">{item.correction_of_report_id}</bdi></p> : null}
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ol>
            <nav aria-label={copy.milestoneTitle} className="flex items-center justify-end gap-3">
              {milestoneResult.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={milestonePageHref(milestoneResult.page - 1)}>{copy.milestonePrevious}</Link></Button> : null}
              {milestoneResult.hasMore ? <Button asChild variant="outline" size="sm"><Link href={milestonePageHref(milestoneResult.page + 1)}>{copy.milestoneNext}</Link></Button> : null}
            </nav>
          </>
        )}
      </section>
    </PageFrame>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="space-y-1"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>;
}

function Status({ locale, status, projectId, contractId, showSlaLink = true }: { locale: "en" | "ar"; status: "denied" | "inaccessible" | "unavailable"; projectId: string; contractId: string; showSlaLink?: boolean }) {
  const copy = dashboardMessages[locale].workspace.penaltyCandidates;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy[status]}</CardDescription>
      </CardHeader>
      <CardContent>
        {showSlaLink ? <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/site-inspection-sla/history`}>
            {dashboardMessages[locale].workspace.siteInspectionSlaHistory.open}
          </Link>
        </Button> : null}
      </CardContent>
    </Card>
  );
}

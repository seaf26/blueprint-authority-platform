"use client";

import { type ReactNode, useMemo, useState } from "react";

import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";
import type { TenderEvaluationQueue } from "@/server/auth/dashboard-data.mjs";

import { TenderPrivateFilePreview } from "../documents/private-file-preview";
import { TenderPrequalificationDecisionForm } from "./decision-form";

function labelFor(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function evidenceLabel(kind: string, locale: DashboardLocale) {
  const labels = dashboardMessages[locale].prequalificationReview.evidenceKinds as Record<string, string>;
  return labels[kind] ?? labelFor(kind);
}

export function TenderReviewWorkspace({
  locale,
  tenderId,
  queue,
  timeZone,
  companyNames = {},
}: {
  locale: DashboardLocale;
  tenderId: string;
  queue: TenderEvaluationQueue;
  timeZone: string;
  /** Registered company id → company name (owner request 19 Dec 2026: show names, not ids). */
  companyNames?: Record<string, string>;
}) {
  const copy = dashboardMessages[locale].prequalificationReview;
  const companyLabel = (companyId: string) => companyNames[companyId] ?? copy.company.replace("{id}", companyId.slice(0, 8));
  const [query, setQuery] = useState("");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const submissions = queue.submissions;
  const filteredSubmissions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase(locale === "ar" ? "ar-EG" : "en-GB");
    if (!normalizedQuery) return submissions;
    return submissions.filter((submission) => {
      const searchable = [
        submission.companyId,
        companyLabel(submission.companyId),
        submission.attemptId,
        ...submission.evidence.flatMap((item) => [item.evidenceKind, item.filename]),
      ]
        .join(" ")
        .toLocaleLowerCase(locale === "ar" ? "ar-EG" : "en-GB");
      return searchable.includes(normalizedQuery);
    });
  }, [locale, query, submissions]);

  const selectedSubmission =
    filteredSubmissions.find((submission) => submission.attemptId === selectedAttemptId) ??
    filteredSubmissions[0] ??
    null;
  const evidenceCount = submissions.reduce((count, submission) => count + submission.evidence.length, 0);

  let submissionContent: ReactNode;
  if (submissions.length === 0) {
    submissionContent = (
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="font-medium">{copy.noPendingTitle}</p>
        <p className="text-muted-foreground mt-1 text-sm">{copy.noPendingDescription}</p>
      </div>
    );
  } else if (filteredSubmissions.length === 0) {
    submissionContent = (
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="font-medium">{copy.noMatchingTitle}</p>
        <p className="text-muted-foreground mt-1 text-sm">{copy.noMatchingDescription}</p>
      </div>
    );
  } else {
    submissionContent = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{copy.contractor}</TableHead>
            <TableHead>{copy.attempt}</TableHead>
            <TableHead>{copy.received}</TableHead>
            <TableHead>{copy.evidence}</TableHead>
            <TableHead>
              <span className="sr-only">{copy.action}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredSubmissions.map((submission) => {
            const selected = submission.attemptId === selectedSubmission?.attemptId;
            return (
              <TableRow aria-selected={selected} key={submission.attemptId}>
                <TableCell>
                  <span className="font-medium" dir="auto">
                    {companyLabel(submission.companyId)}
                  </span>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {copy.attemptOf.replace("{attempt}", String(submission.attemptNumber))}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <time dateTime={submission.submittedAt}>
                    {formatProjectDateTime(submission.submittedAt, locale, timeZone)}
                  </time>
                </TableCell>
                <TableCell>{copy.fileCount.replace("{count}", String(submission.evidence.length))}</TableCell>
                <TableCell className="text-end">
                  <Button
                    aria-pressed={selected}
                    onClick={() => setSelectedAttemptId(submission.attemptId)}
                    size="sm"
                    type="button"
                    variant={selected ? "secondary" : "outline"}
                  >
                    {selected ? copy.selected : copy.reviewDossier}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <PageHeader
        locale={locale}
        title={copy.titleHeading}
        description={copy.introHeading}
        meta={
          <>
            <Badge variant="outline">{copy.preliminaryGate}</Badge>
            <Badge variant="outline">{copy.requirementsBadge}</Badge>
            <span className="text-xs">{copy.noAwardNotice}</span>
          </>
        }
      />

      <section aria-label={copy.reviewSummaryRegion} className="grid gap-3 sm:grid-cols-3">
        <Card size="sm">
          <CardContent className="space-y-1 pt-3">
            <p className="text-muted-foreground text-xs">{copy.pendingSubmissions}</p>
            <p className="text-2xl font-semibold tabular-nums">{submissions.length}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1 pt-3">
            <p className="text-muted-foreground text-xs">{copy.submittedEvidenceFiles}</p>
            <p className="text-2xl font-semibold tabular-nums">{evidenceCount}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1 pt-3">
            <p className="text-muted-foreground text-xs">{copy.tenderReference}</p>
            <p className="font-mono text-sm" dir="ltr">
              {tenderId.slice(0, 8)}
            </p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{copy.requirementsTitle}</CardTitle>
          <CardDescription>{copy.requirementsDescription}</CardDescription>
        </CardHeader>
      </Card>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.85fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{copy.contractorSubmissions}</CardTitle>
            <CardDescription>{copy.searchDescription}</CardDescription>
            <div className="grid gap-2 pt-2">
              <Label htmlFor="tender-submission-search">{copy.searchSubmissions}</Label>
              <Input
                autoComplete="off"
                id="tender-submission-search"
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy.searchPlaceholder}
                type="search"
                value={query}
              />
              <p aria-live="polite" className="text-muted-foreground text-xs">
                {interpolate(copy.showingPending, { shown: filteredSubmissions.length, total: submissions.length })}
              </p>
            </div>
          </CardHeader>
          <CardContent>{submissionContent}</CardContent>
        </Card>

        {selectedSubmission ? (
          <Card className="min-w-0 self-start">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>{copy.dossier}</CardTitle>
                  <CardDescription dir="auto">
                    {companyLabel(selectedSubmission.companyId)}
                  </CardDescription>
                </div>
                <Badge variant="secondary">
                  {copy.attempt} {selectedSubmission.attemptNumber}
                </Badge>
              </div>
              <CardDescription>
                {copy.received}{" "}
                <time dateTime={selectedSubmission.submittedAt}>
                  {formatProjectDateTime(selectedSubmission.submittedAt, locale, timeZone)}
                </time>
                {" · "}
                {copy.packageVersion.replace("{version}", String(selectedSubmission.packageBusinessVersion))}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <h3 className="text-sm font-medium">{copy.submittedEvidence}</h3>
                {selectedSubmission.evidence.map((item) => (
                  <div className="grid gap-2 rounded-xl border p-3" key={item.fileVersionId}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{evidenceLabel(item.evidenceKind, locale)}</p>
                        <p className="text-muted-foreground mt-1 text-xs break-all" dir="auto">
                          {item.filename}
                        </p>
                      </div>
                      <Badge variant="outline">v{item.fileVersionId.slice(0, 8)}</Badge>
                    </div>
                    <p className="text-muted-foreground text-xs">
                      <span dir="auto">{item.mediaType}</span> ·{" "}
                      {interpolate(copy.recordedAt, {
                        date: formatProjectDateTime(item.serverRecordedAt, locale, timeZone),
                      })}
                      {item.expiresAt
                        ? ` · ${interpolate(copy.expiration, { date: formatProjectDate(item.expiresAt, locale, timeZone) })}`
                        : ""}
                    </p>
                    <TenderPrivateFilePreview
                      copy={copy}
                      fileLabel={evidenceLabel(item.evidenceKind, locale)}
                      fileUrl={`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/evidence/${encodeURIComponent(item.fileVersionId)}/download`}
                      locale={locale}
                    />
                  </div>
                ))}
              </div>
              <TenderPrequalificationDecisionForm
                attemptId={selectedSubmission.attemptId}
                attemptVersion={selectedSubmission.attemptNumber}
                locale={locale}
                packageBusinessVersion={selectedSubmission.packageBusinessVersion}
                registrationRecordVersion={selectedSubmission.registrationRecordVersion}
                requirementsVersionId={queue.requirementsVersionId}
                tenderId={tenderId}
              />
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  );
}

"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ProjectDesignDrawingRevision } from "@/server/auth/dashboard-data.mjs";

import { DesignRevisionEvidencePreview } from "./evidence-preview";

export function DesignRevisionComparison({
  projectId,
  drawingId,
  revisions,
  locale,
}: {
  projectId: string;
  drawingId: string;
  revisions: ProjectDesignDrawingRevision[];
  locale: DashboardLocale;
}) {
  const copy = dashboardMessages[locale].workspace.design.revisionHistory;
  const candidates = revisions.filter((revision) => revision.fileVersionId !== null);
  const [leftId, setLeftId] = useState(candidates[candidates.length - 2]?.revisionId ?? candidates[0]?.revisionId ?? "");
  const [rightId, setRightId] = useState(candidates[candidates.length - 1]?.revisionId ?? "");
  const left = candidates.find((revision) => revision.revisionId === leftId);
  const right = candidates.find((revision) => revision.revisionId === rightId);
  const labelStatus = (revision: ProjectDesignDrawingRevision) => ({
    awaiting_evidence: copy.awaitingEvidence,
    draft: copy.draft,
    submitted: copy.submitted,
    "pending-ceo-approval": copy.pendingApproval,
    approved: copy.approved,
    rejected: copy.rejected,
    frozen: copy.frozen,
  })[revision.status] ?? copy.unknown;
  const groupId = `design-revision-compare:${projectId}:${drawingId}`;
  const previewCopy = dashboardMessages[locale].workspace.design.revisionHistory;

  if (candidates.length < 2) {
    return (
      <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <CardHeader>
          <CardTitle>{copy.compareTitle}</CardTitle>
          <CardDescription>{copy.compareDescription}</CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">{copy.compareNeedsTwo}</CardContent>
      </Card>
    );
  }

  const selector = (id: string, value: string, onChange: (value: string) => void) => (
    <label className="grid min-w-0 gap-2 text-sm">
      <span className="text-muted-foreground">{id === "left" ? copy.compareFirst : copy.compareSecond}</span>
      <select
        className="border-input bg-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 text-sm shadow-sm focus-visible:ring-2 focus-visible:outline-none"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {candidates.map((revision) => (
          <option key={revision.revisionId} value={revision.revisionId}>
            {revision.revisionCode} · {labelStatus(revision)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.compareTitle}</CardTitle>
        <CardDescription>{copy.compareDescription}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {selector("left", leftId, setLeftId)}
          {selector("right", rightId, setRightId)}
        </div>
        {left && right && left.revisionId !== right.revisionId ? (
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            {[left, right].map((revision) => (
              <section key={revision.revisionId} className="min-w-0 rounded-lg border p-3" aria-label={`${copy.revision} ${revision.revisionCode}`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium" dir="auto">{revision.revisionCode}</h3>
                  <Badge variant="secondary">{labelStatus(revision)}</Badge>
                </div>
                <DesignRevisionEvidencePreview
                  projectId={projectId}
                  drawingId={drawingId}
                  revisionId={revision.revisionId}
                  revisionCode={revision.revisionCode}
                  revisionStatusLabel={labelStatus(revision)}
                  locale={locale}
                  copy={previewCopy}
                  previewGroupId={groupId}
                />
              </section>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm" role="status">{copy.compareChooseDistinct}</p>
        )}
      </CardContent>
    </Card>
  );
}

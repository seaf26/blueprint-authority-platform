"use client";

import { type ReactNode, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TenderEvaluationQueue } from "@/server/auth/dashboard-data.mjs";

import { TenderPrequalificationDecisionForm } from "./decision-form";

function labelFor(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function CriteriaValue({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || typeof value !== "object") {
    return <span className="text-foreground">{value === null ? "Not specified" : String(value)}</span>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground">No entries</span>;
    return (
      <div className="grid gap-2">
        {value.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: This immutable criteria snapshot has no row state to preserve.
          <div className="rounded-lg border px-3 py-2" key={`${index}-${JSON.stringify(item)}`}>
            <CriteriaValue depth={depth + 1} value={item} />
          </div>
        ))}
      </div>
    );
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return <span className="text-muted-foreground">No details configured</span>;
  if (depth >= 3) {
    return <pre className="overflow-x-auto text-xs whitespace-pre-wrap">{JSON.stringify(value, null, 2)}</pre>;
  }

  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {entries.map(([key, entry]) => (
        <div className="min-w-0 space-y-1" key={key}>
          <dt className="text-muted-foreground text-xs font-medium">{labelFor(key)}</dt>
          <dd className="text-sm">
            <CriteriaValue depth={depth + 1} value={entry} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function evidenceLabel(kind: string) {
  const labels: Record<string, string> = {
    companyRegistration: "Commercial registration",
    projectHistory: "Project references and experience",
    employeeCount: "Workforce capacity",
    equipment: "Equipment schedule",
    financialStatements: "Financial statements",
    solvencyLetter: "Solvency evidence",
    bidBond: "Bid bond",
  };
  return labels[kind] ?? labelFor(kind);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function TenderReviewWorkspace({ tenderId, queue }: { tenderId: string; queue: TenderEvaluationQueue }) {
  const [query, setQuery] = useState("");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const submissions = queue.submissions;
  const filteredSubmissions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return submissions;
    return submissions.filter((submission) => {
      const searchable = [
        submission.companyId,
        submission.attemptId,
        ...submission.evidence.flatMap((item) => [item.evidenceKind, item.filename]),
      ]
        .join(" ")
        .toLocaleLowerCase();
      return searchable.includes(normalizedQuery);
    });
  }, [query, submissions]);

  const selectedSubmission =
    filteredSubmissions.find((submission) => submission.attemptId === selectedAttemptId) ??
    filteredSubmissions[0] ??
    null;
  const evidenceCount = submissions.reduce((count, submission) => count + submission.evidence.length, 0);

  let submissionContent: ReactNode;
  if (submissions.length === 0) {
    submissionContent = (
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="font-medium">No submissions awaiting review</p>
        <p className="text-muted-foreground mt-1 text-sm">
          Submitted attempts appear here after their evidence is received and frozen.
        </p>
      </div>
    );
  } else if (filteredSubmissions.length === 0) {
    submissionContent = (
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="font-medium">No matching contractors</p>
        <p className="text-muted-foreground mt-1 text-sm">Change the search to see other submissions.</p>
      </div>
    );
  } else {
    submissionContent = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Contractor</TableHead>
            <TableHead>Attempt</TableHead>
            <TableHead>Received</TableHead>
            <TableHead>Evidence</TableHead>
            <TableHead>
              <span className="sr-only">Action</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredSubmissions.map((submission) => {
            const selected = submission.attemptId === selectedSubmission?.attemptId;
            return (
              <TableRow aria-selected={selected} key={submission.attemptId}>
                <TableCell>
                  <span className="font-medium">Company {submission.companyId.slice(0, 8)}</span>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{submission.attemptNumber} of 2</Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <time dateTime={submission.submittedAt}>{formatDate(submission.submittedAt)}</time>
                </TableCell>
                <TableCell>{submission.evidence.length} files</TableCell>
                <TableCell className="text-right">
                  <Button
                    aria-pressed={selected}
                    onClick={() => setSelectedAttemptId(submission.attemptId)}
                    size="sm"
                    type="button"
                    variant={selected ? "secondary" : "outline"}
                  >
                    {selected ? "Selected" : "Review dossier"}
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
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Initial Pass/Fail gate</Badge>
            {queue.criteria ? <Badge variant="outline">Criteria v{queue.criteria.version}</Badge> : null}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Prequalification review</h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Review each submitted contractor dossier against this Tender’s configured requirements. The queue contains
            pending submissions only; each decision is recorded against the exact submission and criteria version.
          </p>
        </div>
        <p className="text-muted-foreground max-w-xs text-xs leading-relaxed">
          This screen covers the preliminary qualification gate. It does not display BOQ prices or make an award.
        </p>
      </header>

      <section aria-label="Review summary" className="grid gap-3 sm:grid-cols-3">
        <Card size="sm">
          <CardContent className="space-y-1 pt-3">
            <p className="text-muted-foreground text-xs">Pending submissions</p>
            <p className="text-2xl font-semibold tabular-nums">{submissions.length}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1 pt-3">
            <p className="text-muted-foreground text-xs">Submitted evidence files</p>
            <p className="text-2xl font-semibold tabular-nums">{evidenceCount}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1 pt-3">
            <p className="text-muted-foreground text-xs">Tender reference</p>
            <p className="font-mono text-sm">{tenderId.slice(0, 8)}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Requirements for this Tender</CardTitle>
          <CardDescription>
            {queue.criteria
              ? `Current configured criteria, version ${queue.criteria.version}. The display follows the saved structure so Tender-specific fields can evolve.`
              : "No active criteria are configured for this Project and Work Field. Decision entry is unavailable."}
          </CardDescription>
        </CardHeader>
        {queue.criteria ? (
          <CardContent>
            <CriteriaValue value={queue.criteria.document} />
          </CardContent>
        ) : null}
      </Card>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.85fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Contractor submissions</CardTitle>
            <CardDescription>Search by company reference, evidence type, or submitted filename.</CardDescription>
            <div className="grid gap-2 pt-2">
              <Label htmlFor="tender-submission-search">Search submissions</Label>
              <Input
                autoComplete="off"
                id="tender-submission-search"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Company reference or document"
                type="search"
                value={query}
              />
              <p aria-live="polite" className="text-muted-foreground text-xs">
                Showing {filteredSubmissions.length} of {submissions.length} pending submissions.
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
                  <CardTitle>Contractor dossier</CardTitle>
                  <CardDescription>Company {selectedSubmission.companyId.slice(0, 8)}</CardDescription>
                </div>
                <Badge variant="secondary">Attempt {selectedSubmission.attemptNumber}</Badge>
              </div>
              <CardDescription>
                Received{" "}
                <time dateTime={selectedSubmission.submittedAt}>{formatDate(selectedSubmission.submittedAt)}</time>
                {" · "}package version {selectedSubmission.packageBusinessVersion}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <h3 className="text-sm font-medium">Submitted evidence</h3>
                {selectedSubmission.evidence.map((item) => (
                  <div className="grid gap-2 rounded-xl border p-3" key={item.fileVersionId}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{evidenceLabel(item.evidenceKind)}</p>
                        <p className="text-muted-foreground mt-1 text-xs break-all">{item.filename}</p>
                      </div>
                      <Badge variant="outline">v{item.fileVersionId.slice(0, 8)}</Badge>
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {item.mediaType} · recorded {formatDate(item.serverRecordedAt)}
                      {item.expiresAt ? ` · expires ${item.expiresAt}` : ""}
                    </p>
                    <a
                      className="text-primary w-fit text-sm font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                      href={`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/evidence/${encodeURIComponent(item.fileVersionId)}/download`}
                    >
                      Download this version
                    </a>
                  </div>
                ))}
              </div>
              <TenderPrequalificationDecisionForm
                attemptId={selectedSubmission.attemptId}
                attemptVersion={selectedSubmission.attemptNumber}
                criteria={queue.criteria}
                packageBusinessVersion={selectedSubmission.packageBusinessVersion}
                registrationRecordVersion={selectedSubmission.registrationRecordVersion}
                tenderId={tenderId}
              />
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  );
}

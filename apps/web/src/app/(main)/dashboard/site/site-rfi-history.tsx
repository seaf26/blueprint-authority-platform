"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

import { SiteEvidencePreview } from "./site-evidence-preview";

type Answer = {
  answerRef: { recordId: string; businessVersion: number };
  text: string;
  issuedAt: string;
  requiresReinspection: boolean;
  reinspectionStatus: "not-required" | "required" | "request-submitted";
  followUpInspectionRef: { recordId: string; businessVersion: number } | null;
  designRevisionRef: { recordId: string; businessVersion: number };
  attachments: { fileVersionId: string; filename: string }[];
} | null;
type HistoryItem = {
  id: string;
  businessVersion: number;
  state: "submitted" | "routed" | "answered";
  subject: string;
  question: string;
  submittedAt: string;
  attachments: { fileVersionId: string; filename: string }[];
  answer: Answer;
};
type HistoryResponse = { status: string; items?: HistoryItem[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SiteRfiHistory({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const previewCopy = dashboardMessages[locale].siteInspection;
  const reinspectionCopy = previewCopy.reinspection;
  const historyCopy = dashboardMessages[locale].siteInspection.rfiHistory;
  const numberFormatter = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [items, setItems] = useState<HistoryItem[]>([]);

  const refresh = useCallback(async (id: string, alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(id)}/site-rfi-history`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as HistoryResponse | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(contractId, () => alive);
    return () => {
      alive = false;
    };
  }, [contractId, refresh]);

  if (state === "hidden") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{historyCopy.title}</CardTitle>
        <CardDescription>{historyCopy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "loading" ? <p role="status">{historyCopy.loading}</p> : null}
        {state === "unavailable" ? <p role="status">{historyCopy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p role="status">{historyCopy.empty}</p> : null}
        {items.map((item) => (
          <details key={item.id} id={`site-rfi-${item.id}`} className="rounded-md border p-4">
            <summary className="cursor-pointer font-medium">
              {item.subject} · {historyCopy.stateLabels[item.state]}
            </summary>
            <p dir="auto" className="mt-3 text-sm whitespace-pre-wrap">{item.question}</p>
            {item.attachments.length > 0 ? (
              <div className="mt-3 flex flex-col gap-1 text-sm">
                <span className="font-medium">{historyCopy.questionFiles}</span>
                {item.attachments.map((file) => (
                  <SiteEvidencePreview
                    key={file.fileVersionId}
                    href={`/api/contracts/${encodeURIComponent(contractId ?? "")}/site-rfis/${encodeURIComponent(item.id)}/attachments/question/${encodeURIComponent(file.fileVersionId)}`}
                    label={file.filename}
                    previewLabel={previewCopy.previewFile}
                    closeLabel={previewCopy.closePreview}
                    downloadLabel={previewCopy.openOrDownloadFile}
                    loadingLabel={previewCopy.previewLoading}
                    unsupportedLabel={previewCopy.previewUnsupported}
                    failedLabel={previewCopy.previewFailed}
                  />
                ))}
              </div>
            ) : null}
            <p className="text-muted-foreground mt-2 text-xs">
              {historyCopy.submitted} {formatProjectDateTime(item.submittedAt, locale, timeZone)}
            </p>
            {item.answer ? (
              <div className="bg-muted mt-4 rounded-md p-3">
                <h3 className="text-sm font-medium">{historyCopy.formalAnswer}</h3>
                <p dir="auto" className="mt-2 text-sm whitespace-pre-wrap">{item.answer.text}</p>
                <p className="text-muted-foreground mt-2 text-xs">
                  {historyCopy.issued} {formatProjectDateTime(item.answer.issuedAt, locale, timeZone)} ·{" "}
                  {historyCopy.linkedToRevision} v
                  <bdi dir="ltr">{numberFormatter.format(item.answer.designRevisionRef.businessVersion)}</bdi>
                </p>
                {item.answer.requiresReinspection ? (
                  <div className="mt-3 rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm dark:bg-amber-950/20">
                    <p className="font-medium" role="status">
                      {item.answer.reinspectionStatus === "required"
                        ? reinspectionCopy.required
                        : reinspectionCopy.requestSubmitted}
                    </p>
                    <p className="mt-1 text-xs">
                      {reinspectionCopy.answerReference}:{" "}
                      <bdi dir="ltr">
                        {item.answer.answerRef.recordId} v
                        {numberFormatter.format(item.answer.answerRef.businessVersion)}
                      </bdi>
                    </p>
                    {item.answer.reinspectionStatus === "required" ? (
                      <>
                        <p className="mt-2 text-xs">{reinspectionCopy.requiredDetail}</p>
                        <a
                          className="mt-2 inline-flex font-medium underline"
                          href={`/dashboard/site?contractId=${encodeURIComponent(contractId ?? "")}&rfiAnswerId=${encodeURIComponent(item.answer.answerRef.recordId)}&rfiAnswerVersion=${item.answer.answerRef.businessVersion}#site-inspection-request`}
                        >
                          {reinspectionCopy.requestFollowUp}
                        </a>
                      </>
                    ) : (
                      <p className="mt-2 text-xs">{reinspectionCopy.requestSubmittedDetail}</p>
                    )}
                  </div>
                ) : null}
                {item.answer.attachments.length > 0 ? (
                  <div className="mt-3 flex flex-col gap-1 text-sm">
                    <span className="font-medium">{historyCopy.answerFiles}</span>
                    {item.answer.attachments.map((file) => (
                      <SiteEvidencePreview
                        key={file.fileVersionId}
                        href={`/api/contracts/${encodeURIComponent(contractId ?? "")}/site-rfis/${encodeURIComponent(item.id)}/attachments/answer/${encodeURIComponent(file.fileVersionId)}`}
                        label={file.filename}
                        previewLabel={previewCopy.previewFile}
                        closeLabel={previewCopy.closePreview}
                        downloadLabel={previewCopy.openOrDownloadFile}
                        loadingLabel={previewCopy.previewLoading}
                        unsupportedLabel={previewCopy.previewUnsupported}
                        failedLabel={previewCopy.previewFailed}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </details>
        ))}
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={state === "loading" || !contractId}
          onClick={() => contractId && void refresh(contractId)}
        >
          {historyCopy.refresh}
        </Button>
      </CardContent>
    </Card>
  );
}

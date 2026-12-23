"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { keepSiteList, readSiteList } from "@/lib/offline/client";

import { siteOutboxCopy } from "./site-outbox-copy";
import { SavedOnSiteLine, useSavedOnSite } from "./site-saved-on-site";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function localizedState(state: string, locale: DashboardLocale) {
  const labels = dashboardMessages[locale].siteInspection.states as Record<string, string>;
  return Object.hasOwn(labels, state) ? labels[state] : state;
}

type Inspection = {
  ref: { recordId: string; businessVersion: number };
  inspectionNumber: number | null;
  activity: string;
  locationGrid: string;
  discipline: string;
  state: string;
  submittedAt: string;
  dueAt: string | null;
  originalDueAt: string | null;
  adjustedDueAt: string | null;
  coordinationInstructions?: { decisionType: string; instruction: string; sequencePosition: number | null; recordedAt: string }[];
};

export function SiteInspectionHistory({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const canOpenInspections = useCanOpenSiteInspections();
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const projectId = search.get("projectId");
  const copy = dashboardMessages[locale].siteInspectionHistory;
  const coordinationTypeLabels = copy.coordinationTypes as Record<string, string>;
  const disciplineLabels = dashboardMessages[locale].siteContractorDrawings.disciplines;
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [items, setItems] = useState<Inspection[]>([]);
  const [keptAt, setKeptAt] = useState<string | null>(null);
  const savedOnSite = useSavedOnSite(
    contractId ?? "",
    "inspection-request",
    items.map((item) => item.ref.recordId),
  );
  const load = useCallback(async () => {
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    setState("loading");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-my-inspection-requests`, {
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      // Spec 347: kept on the phone for reading without signal.
      void keepSiteList(`my-inspections:${contractId}`, body.items);
      setKeptAt(null);
      setItems(body.items);
      setState("ready");
    } catch {
      const kept = await readSiteList<Inspection[]>(`my-inspections:${contractId}`);
      if (!kept || !Array.isArray(kept.value)) return setState("unavailable");
      setKeptAt(kept.savedAt);
      setItems(kept.value);
      setState("ready");
    }
  }, [contractId]);
  useEffect(() => {
    void load();
  }, [load]);

  // Owner decision 9 Dec 2026 (hide unusable): a part this account cannot use is left out, not shown as a refusal.
  if (state === "hidden") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3 px-6 pb-6">
        {state === "loading" ? <p role="status">{copy.loading}</p> : null}
        {keptAt ? (
          <p className="text-muted-foreground text-sm" role="status">
            {siteOutboxCopy[locale].listFromPhone.replace("{when}", formatProjectDateTime(keptAt, locale, timeZone))}
          </p>
        ) : null}
        {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p role="status">{copy.empty}</p> : null}
        {state === "ready"
          ? items.map((item) => (
              <article className="rounded-md border p-3" key={item.ref.recordId}>
                <p className="font-medium"><bdi dir="auto">{item.activity}</bdi></p>
                <SavedOnSiteLine time={savedOnSite.get(item.ref.recordId)} locale={locale} timeZone={timeZone} />
                {item.inspectionNumber !== null ? (
                  <p className="text-muted-foreground text-sm">
                    {copy.inspectionNumber} <bdi dir="ltr">{new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.inspectionNumber)}</bdi>
                  </p>
                ) : null}
                <p className="text-muted-foreground text-sm">
                  <bdi dir="auto">{localizedState(item.state, locale)}</bdi> ·{" "}
                  <bdi dir="auto">{disciplineLabels[item.discipline as keyof typeof disciplineLabels] ?? item.discipline}</bdi> ·{" "}
                  <bdi dir="auto">{item.locationGrid}</bdi>
                </p>
                <p className="text-muted-foreground text-sm">
                  {copy.submitted}{" "}
                  {formatProjectDateTime(item.submittedAt, locale, timeZone)}
                </p>
                <p className="text-muted-foreground text-sm">
                  {item.adjustedDueAt
                    ? `${copy.adjustedDue} ${formatProjectDateTime(item.adjustedDueAt, locale, timeZone)}`
                    : copy.noDeadline}
                </p>
                {item.originalDueAt && item.adjustedDueAt && item.originalDueAt !== item.adjustedDueAt ? (
                  <p className="text-muted-foreground text-sm">
                    {copy.originalDue}{" "}
                    {formatProjectDateTime(item.originalDueAt, locale, timeZone)}
                  </p>
                ) : null}
                {item.coordinationInstructions?.map((decision, index) => (
                  <div className="mt-3 rounded-md border-s-2 border-primary bg-muted/40 p-3 text-sm" key={`${decision.recordedAt}-${index}`}>
                    <p className="font-medium">{copy.coordinationTitle}</p>
                    <p className="text-muted-foreground">{coordinationTypeLabels[decision.decisionType] ?? decision.decisionType}
                      {decision.sequencePosition ? ` · ${copy.sequencePosition} ${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(decision.sequencePosition)}` : ""}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap"><bdi dir="auto">{decision.instruction}</bdi></p>
                    <p className="mt-1 text-xs text-muted-foreground">{copy.recorded} {formatProjectDateTime(decision.recordedAt, locale, timeZone)}</p>
                  </div>
                ))}
                {projectId && canOpenInspections ? (
                  <Link
                    className="text-primary text-sm underline underline-offset-4"
                    href={`/dashboard/site/inspections/${encodeURIComponent(item.ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId ?? "")}`}
                  >
                    {copy.openRequest}
                  </Link>
                ) : null}
              </article>
            ))
          : null}
      </div>
    </Card>
  );
}

"use client";

import { PageHeader } from "@/components/app/page-header";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";

type Inspection = {
  inspectionRef: { recordId: string; businessVersion: number };
  contractId: string;
  contractorCompanyId: string;
  state: string;
  inspectionWindow: { startDate: string; endDate: string };
  submittedAt: string;
};
type Overlap = { locationGrid: string; inspections: [Inspection, Inspection] };
type Decision = {
  decisionType: string;
  reason: string;
  recordedAt: string;
  inspectionRefs: Inspection[];
  contractorInstructions?: Record<string, string>;
};

const number = (value: unknown, locale: DashboardLocale): string =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(Number(value));

export function InspectionCoordinationWorkspace({
  projectId,
  locale,
  timeZone,
}: {
  projectId: string;
  locale: DashboardLocale;
  timeZone: string;
}) {
  const copy = dashboardMessages[locale].siteInspectionCoordination;
  const typeLabels = copy.types as Record<string, string>;
  const stateLabels = copy.states as Record<string, string>;
  const [status, setStatus] = useState<"loading" | "ready" | "denied" | "unavailable">("loading");
  const [overlaps, setOverlaps] = useState<Overlap[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [selected, setSelected] = useState(0);
  const [kind, setKind] = useState<"sequence" | "joint-inspection" | "release-condition">("sequence");
  const [sequenceFirst, setSequenceFirst] = useState(0);
  const [reason, setReason] = useState("");
  const [instructions, setInstructions] = useState<[string, string]>(["", ""]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const pendingCommandId = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    setStatus("loading");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site/inspection-coordination`, { cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        setStatus("denied");
        return;
      }
      if (!response.ok || body?.status !== "ready" || !Array.isArray(body.data?.overlaps) || !Array.isArray(body.data?.decisions)) {
        setStatus("unavailable");
        return;
      }
      setOverlaps(body.data.overlaps as Overlap[]);
      setDecisions(body.data.decisions as Decision[]);
      setSelected(0);
      setReason("");
      setInstructions(["", ""]);
      pendingCommandId.current = null;
      setStatus("ready");
    } catch {
      setStatus("unavailable");
    }
  }, [projectId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const submit = async () => {
    const pair = overlaps[selected];
    if (!pair || !reason.trim() || instructions.some((value) => !value.trim())) return;
    const encodedCsrf = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
    let csrf = "";
    try { csrf = encodedCsrf ? decodeURIComponent(encodedCsrf) : ""; } catch { csrf = ""; }
    if (!csrf) { setMessage(copy.csrf); return; }
    const ordered = kind === "sequence" && sequenceFirst === 1
      ? [pair.inspections[1], pair.inspections[0]]
      : pair.inspections;
    const commandId = pendingCommandId.current ?? crypto.randomUUID();
    pendingCommandId.current = commandId;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site/inspection-coordination`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          commandId,
          decisionType: kind,
          reason: reason.trim(),
          inspectionRefs: ordered.map((item) => ({ recordId: item.inspectionRef.recordId, businessVersion: item.inspectionRef.businessVersion })),
          contractorInstructions: {
            [pair.inspections[0].contractorCompanyId]: instructions[0].trim(),
            [pair.inspections[1].contractorCompanyId]: instructions[1].trim(),
          },
        }),
      });
      if (!response.ok) {
        if (response.status === 409) {
          pendingCommandId.current = null;
          setMessage(copy.conflict);
        } else setMessage(copy.saveError);
        return;
      }
      pendingCommandId.current = null;
      setReason("");
      setInstructions(["", ""]);
      setMessage(copy.saved);
      await refresh();
    } catch {
      setMessage(copy.saveError);
    } finally {
      setSaving(false);
    }
  };

  const active = overlaps[selected];
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
    <PageHeader locale={locale} title={copy.title} description={copy.description} />
    <Card>
      <CardContent className="space-y-5">
        {status === "loading" ? <p role="status">{copy.loading}</p> : null}
        {status === "denied" ? <p role="status">{copy.denied}</p> : null}
        {status === "unavailable" ? <div role="alert" className="space-y-2"><p>{copy.unavailable}</p><Button variant="outline" onClick={() => void refresh()}>{copy.retry}</Button></div> : null}
        {status === "ready" && overlaps.length === 0 ? <p role="status">{copy.empty}</p> : null}
        {status === "ready" && overlaps.length > 0 ? <>
          <label className="grid gap-2 text-sm font-medium">
            {copy.overlapPair}
            <select className="h-10 rounded-md border bg-background px-3" value={selected} onChange={(event) => {
              setSelected(Number(event.target.value));
              setReason("");
              setInstructions(["", ""]);
              pendingCommandId.current = null;
            }}>
              {overlaps.map((item, index) => <option value={index} key={`${item.inspections[0].inspectionRef.recordId}-${item.inspections[1].inspectionRef.recordId}`}>
                {copy.location} {item.locationGrid} · {item.inspections.map((inspection) => inspection.inspectionRef.recordId.slice(0, 8)).join(" / ")}
              </option>)}
            </select>
          </label>
          {active ? <div className="grid gap-3 md:grid-cols-2">
            {active.inspections.map((inspection, index) => <div className="rounded-md border p-3 text-sm" key={inspection.inspectionRef.recordId}>
              <p className="font-medium">{copy.contractor} {number(index + 1, locale)}</p>
              <p className="text-muted-foreground">{copy.contract} <bdi dir="ltr">{inspection.contractId}</bdi></p>
              <p className="text-muted-foreground">{copy.company} <bdi dir="ltr">{inspection.contractorCompanyId}</bdi></p>
              <p>{copy.window}: {formatProjectDate(inspection.inspectionWindow.startDate, locale, timeZone)} – {formatProjectDate(inspection.inspectionWindow.endDate, locale, timeZone)}</p>
              <p>{copy.state}: <bdi dir="auto">{stateLabels[inspection.state] ?? inspection.state}</bdi></p>
            </div>)}
          </div> : null}
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">{copy.decisionType}
              <select className="h-10 rounded-md border bg-background px-3" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); pendingCommandId.current = null; }}>
                <option value="sequence">{typeLabels.sequence}</option>
                <option value="joint-inspection">{typeLabels["joint-inspection"]}</option>
                <option value="release-condition">{typeLabels["release-condition"]}</option>
              </select>
            </label>
            {kind === "sequence" ? <label className="grid gap-2 text-sm font-medium">{copy.firstContractor}
              <select className="h-10 rounded-md border bg-background px-3" value={sequenceFirst} onChange={(event) => { setSequenceFirst(Number(event.target.value)); pendingCommandId.current = null; }}>
                <option value={0}>{copy.contractor} 1</option><option value={1}>{copy.contractor} 2</option>
              </select>
            </label> : null}
          </div>
          <label className="grid gap-2 text-sm font-medium">{copy.reason}
            <textarea className="min-h-20 rounded-md border bg-background p-3" maxLength={4000} value={reason} onChange={(event) => { setReason(event.target.value); pendingCommandId.current = null; }} />
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            {instructions.map((instruction, index) => <label className="grid gap-2 text-sm font-medium" key={index}>{copy.contractor} {number(index + 1, locale)} · {copy.instruction}
              <textarea className="min-h-20 rounded-md border bg-background p-3" maxLength={2000} value={instruction} onChange={(event) => { setInstructions((current) => current.map((item, currentIndex) => currentIndex === index ? event.target.value : item) as [string, string]); pendingCommandId.current = null; }} />
            </label>)}
          </div>
          <p className="text-sm text-muted-foreground">{copy.noWorkflowEffect}</p>
          {message ? <p role="status">{message}</p> : null}
          <Button disabled={saving || !reason.trim() || instructions.some((value) => !value.trim())} onClick={() => void submit()}>{saving ? copy.saving : copy.save}</Button>
        </> : null}
        {decisions.length ? <section className="space-y-3 border-t pt-4">
          <h3 className="font-semibold">{copy.history}</h3>
          {decisions.map((decision, index) => <article className="rounded-md border p-3 text-sm" key={`${decision.recordedAt}-${index}`}>
            <p className="font-medium">{typeLabels[decision.decisionType] ?? decision.decisionType} · {formatProjectDateTime(decision.recordedAt, locale, timeZone)}</p>
            <p className="whitespace-pre-wrap"><bdi dir="auto">{decision.reason}</bdi></p>
            <p className="text-muted-foreground">{decision.inspectionRefs.map((item) => item.inspectionRef.recordId.slice(0, 8)).join(" / ")}</p>
            <ul className="mt-2 space-y-1">
              {Object.entries(decision.contractorInstructions ?? {}).map(([companyId, instruction]) => (
                <li key={companyId}><bdi dir="ltr">{companyId}</bdi>: <bdi dir="auto">{instruction}</bdi></li>
              ))}
            </ul>
          </article>)}
        </section> : null}
      </CardContent>
    </Card>
    </div>
  );
}

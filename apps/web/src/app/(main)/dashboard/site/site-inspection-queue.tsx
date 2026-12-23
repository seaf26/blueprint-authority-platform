"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";
import { useRouter, useSearchParams } from "next/navigation";

import { BlockerHelp } from "@/components/blocker-help";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteInspectionQueueMessages } from "@/lib/dashboard-locale";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { executionBlockerCopy } from "@/lib/i18n/execution-blocker-copy";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A 403 that is the role saying no, not a stale page (the session check answers `invalid`); only then is anyone told. */
async function refusedForRole(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  const body = (await response.json().catch(() => null)) as { status?: string } | null;
  return body?.status !== "invalid";
}
type Item = {
  id: string;
  state: "open" | "claimed";
  inspection_number: number | null;
  activity: string;
  location_grid: string;
  inspection_window_start_date: string | null;
  inspection_window_end_date: string | null;
  inspection_type: string;
  submitted_at: string;
  due_at: string | null;
  original_due_at: string | null;
  adjusted_due_at: string | null;
  response_window_started_at: string | null;
  response_window_ends_at: string | null;
  record_version: number;
  current_assignee: { id: string; label: string } | null;
  assignable_accounts: Array<{ id: string; label: string }>;
  work_item: { code: string; description: string; discipline: string };
  /** A new request the Resident Engineer may send to one engineer (owner decision 11 Dec 2026). */
  sendable?: boolean;
  /** The request's own discipline; sent only with requests to send. */
  discipline?: string;
};

export function SiteInspectionQueue({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const canOpenInspections = useCanOpenSiteInspections();
  const router = useRouter();
  const copy = siteInspectionQueueMessages[locale];
  const disciplineLabels = dashboardMessages[locale].siteContractorDrawings.disciplines;
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const projectId = search.get("projectId");
  const [state, setState] = useState<"idle" | "loading" | "ready" | "denied" | "unavailable">("idle");
  const [items, setItems] = useState<Item[]>([]);
  const [sortMode, setSortMode] = useState<"submitted" | "deadline">("submitted");
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimMessage, setClaimMessage] = useState("");
  // Owner rule 17 Dec 2026: an action refused because it is the Resident Engineer's step names them and tells them.
  const [refusal, setRefusal] = useState<string | null>(null);
  const blockerCopy = executionBlockerCopy[locale];
  const [selectedAssignees, setSelectedAssignees] = useState<Record<string, string>>({});
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
  const load = useCallback(async () => {
    if (!contractId || !UUID.test(contractId)) return;
    setState("loading");
    try {
      const [response, toSend] = await Promise.all([
        fetch(`/api/contracts/${contractId}/site-inspections`, { cache: "no-store" }),
        // New requests the Resident Engineer may send; empty or refused for everyone else.
        fetch(`/api/contracts/${contractId}/site-inspections-to-send`, { cache: "no-store" })
          .then(async (reply) => (reply.ok ? ((await reply.json().catch(() => null))?.data?.items ?? []) : []))
          .catch(() => []),
      ]);
      const body = await response.json().catch(() => null);
      if (response.status === 403 || response.status === 404) return setState("denied");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      const queued = body.items as Item[];
      const sendable = (Array.isArray(toSend) ? (toSend as Item[]) : [])
        .filter((item) => typeof item?.id === "string" && !queued.some((queuedItem) => queuedItem.id === item.id))
        .map((item) => ({ ...item, sendable: true }));
      body.items = [...sendable, ...queued];
      setItems(body.items);
      setSelectedAssignees((current) => {
        const next = { ...current };
        for (const item of body.items as Item[]) {
          if (!item.assignable_accounts.some((account) => account.id === next[item.id])) delete next[item.id];
        }
        return next;
      });
      setState("ready");
    } catch {
      setState("unavailable");
    }
  }, [contractId]);
  const orderedItems = useMemo(() => {
    if (sortMode === "submitted") return items;
    return [...items].sort((left, right) => {
      const leftDeadline = left.adjusted_due_at ? Date.parse(left.adjusted_due_at) : Number.POSITIVE_INFINITY;
      const rightDeadline = right.adjusted_due_at ? Date.parse(right.adjusted_due_at) : Number.POSITIVE_INFINITY;
      return leftDeadline - rightDeadline
        || Date.parse(left.submitted_at) - Date.parse(right.submitted_at)
        || left.id.localeCompare(right.id);
    });
  }, [items, sortMode]);
  useEffect(() => {
    void load();
  }, [load]);
  const claim = async (inspectionId: string) => {
    if (!contractId) return;
    setClaiming(inspectionId);
    setClaimMessage("");
    setRefusal(null);
    try {
      const response = await fetch(`/api/contracts/${contractId}/site-inspections/${inspectionId}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ commandId: crypto.randomUUID() }),
      });
      if (response.ok) {
        setClaimMessage(copy.claimSucceeded);
        // UX plan step 4 (owner request 11 Dec 2026): claiming opens the inspection at its grade form, one click
        // instead of "View details" then scrolling to Grade.
        if (projectId && UUID.test(projectId) && canOpenInspections) {
          router.push(`/dashboard/site/inspections/${inspectionId}?contractId=${contractId}&projectId=${projectId}#grade`);
          return;
        }
      } else if (await refusedForRole(response)) {
        setRefusal(blockerCopy.inspectionClaimNeedsRe);
      } else if (response.status === 403) {
        setClaimMessage(copy.claimForbidden);
      } else if (response.status === 404 || response.status === 409) {
        setClaimMessage(copy.claimUnavailable);
      } else {
        setClaimMessage(copy.claimFailed);
      }
    } catch {
      setClaimMessage(copy.claimInterrupted);
    } finally {
      setClaiming(null);
      await load();
    }
  };
  const reassign = async (item: Item) => {
    if (!contractId || !selectedAssignees[item.id]) return;
    setClaiming(item.id);
    setClaimMessage("");
    setRefusal(null);
    try {
      const response = await fetch(`/api/contracts/${contractId}/site-inspections/${item.id}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ commandId: crypto.randomUUID(), targetAccountId: selectedAssignees[item.id], recordVersion: item.record_version }),
      });
      if (response.ok) setClaimMessage(copy.reassignSucceeded);
      else if (await refusedForRole(response)) setRefusal(blockerCopy.inspectionReassignNeedsRe);
      else if (response.status === 403) setClaimMessage(copy.reassignForbidden);
      else if (response.status === 404 || response.status === 409) setClaimMessage(copy.reassignUnavailable);
      else setClaimMessage(copy.reassignFailed);
    } catch {
      setClaimMessage(copy.reassignFailed);
    } finally {
      setClaiming(null);
      await load();
    }
  };
  const send = async (item: Item) => {
    if (!contractId || !selectedAssignees[item.id]) return;
    setClaiming(item.id);
    setClaimMessage("");
    setRefusal(null);
    try {
      const response = await fetch(`/api/contracts/${contractId}/site-inspections/${item.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ targetAccountId: selectedAssignees[item.id] }),
      });
      if (response.ok) setClaimMessage(copy.sendSucceeded);
      else if (await refusedForRole(response)) setRefusal(blockerCopy.inspectionSendNeedsRe);
      else if (response.status === 403) setClaimMessage(copy.sendForbidden);
      else if (response.status === 404 || response.status === 409) setClaimMessage(copy.sendUnavailable);
      else setClaimMessage(copy.sendFailed);
    } catch {
      setClaimMessage(copy.sendFailed);
    } finally {
      setClaiming(null);
      await load();
    }
  };
  if (!contractId || !UUID.test(contractId))
    return <Status locale={locale} title={copy.invalidScopeTitle} detail={copy.invalidScopeDetail} />;
  // Owner decision 9 Dec 2026 (hide unusable): a part this account cannot use is left out, not shown as a refusal.
  if (state === "denied") return null;
  if (state === "loading" || state === "idle")
    return <Status locale={locale} title={copy.loadingTitle} detail={copy.loadingDetail} />;
  if (state === "unavailable")
    return <Status locale={locale} title={copy.unavailableTitle} detail={copy.unavailableDetail} />;
  if (!items.length)
    return <Status locale={locale} title={copy.emptyTitle} detail={claimMessage || copy.emptyDetail} />;
  return (
    <div className="grid gap-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="grid gap-1">
        <h3 className="font-semibold">{copy.title}</h3>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      <div>
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="text-sm font-medium">{copy.queueSortLabel}</legend>
          <Button type="button" size="sm" variant={sortMode === "submitted" ? "default" : "outline"} aria-pressed={sortMode === "submitted"} onClick={() => setSortMode("submitted")}>{copy.sortBySubmission}</Button>
          <Button type="button" size="sm" variant={sortMode === "deadline" ? "default" : "outline"} aria-pressed={sortMode === "deadline"} onClick={() => setSortMode("deadline")}>{copy.sortByDeadline}</Button>
          <span className="text-xs text-muted-foreground">{copy.queueSortHint}</span>
        </fieldset>
        {claimMessage ? (
          <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
            {claimMessage}
          </p>
        ) : null}
        {refusal && projectId && UUID.test(projectId) ? (
          <BlockerHelp
            projectId={projectId}
            blockers={[{ kind: "site.inspection-needs-re", subjectId: contractId, reason: refusal }]}
            notify
            title={blockerCopy.siteTitle}
          />
        ) : null}
        {refusal && !(projectId && UUID.test(projectId)) ? (
          <p className="text-sm" role="alert">
            {refusal}
          </p>
        ) : null}
      </div>
      {orderedItems.map((item) => (
        <Card key={item.id} id={`site-inspection-${item.id}`}>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>
                  <bdi dir="ltr">{item.work_item.code}</bdi>: {item.activity}
                </CardTitle>
                <CardDescription>
                  {item.work_item.description} · {item.location_grid} · {item.inspection_type}
                </CardDescription>
                {item.inspection_number !== null ? (
                  <p className="text-muted-foreground text-sm">
                    {copy.inspectionNumber} <bdi dir="ltr">{new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.inspection_number)}</bdi>
                  </p>
                ) : null}
                <p className="text-muted-foreground text-sm">
                  {copy.submitted} {formatProjectDateTime(item.submitted_at, locale, timeZone)}
                </p>
                {item.inspection_window_start_date && item.inspection_window_end_date ? (
                  <p className="text-muted-foreground text-sm">
                    {copy.proposedWindow}: {new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${item.inspection_window_start_date}T00:00:00Z`))}
                    {" – "}
                    {new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${item.inspection_window_end_date}T00:00:00Z`))}
                  </p>
                ) : null}
                <p className="text-muted-foreground text-sm">
                  {item.adjusted_due_at
                    ? `${copy.adjustedDue} ${formatProjectDateTime(item.adjusted_due_at, locale, timeZone)}`
                    : copy.deadlineNotConfigured}
                </p>
                {item.original_due_at && item.adjusted_due_at && item.original_due_at !== item.adjusted_due_at ? (
                  <p className="text-muted-foreground text-sm">
                    {copy.originalDue} {formatProjectDateTime(item.original_due_at, locale, timeZone)}
                  </p>
                ) : null}
                {item.response_window_started_at && item.response_window_ends_at ? (
                  <p className="text-muted-foreground text-sm">
                    {copy.responseWindow} {formatProjectDateTime(item.response_window_started_at, locale, timeZone)} – {formatProjectDateTime(item.response_window_ends_at, locale, timeZone)}
                  </p>
                ) : null}
              </div>
              <Badge>
                <bdi dir="auto">
                  {disciplineLabels[item.work_item.discipline as keyof typeof disciplineLabels] ?? item.work_item.discipline}
                </bdi>
              </Badge>
            </div>
            {item.sendable ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm">{copy.notTakenYet}</p>
                {item.assignable_accounts.length ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`site-send-${item.id}`}>
                      {copy.chooseEngineer}
                    </label>
                    <select
                      id={`site-send-${item.id}`}
                      className="h-10 rounded-md border bg-background px-3 text-sm"
                      value={selectedAssignees[item.id] ?? ""}
                      onChange={(event) =>
                        setSelectedAssignees((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                    >
                      <option value="" disabled>
                        {copy.chooseEngineer}
                      </option>
                      {item.assignable_accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.label}
                        </option>
                      ))}
                    </select>
                    <Button disabled={claiming === item.id || !selectedAssignees[item.id]} onClick={() => void send(item)}>
                      {claiming === item.id ? copy.sending : copy.send}
                    </Button>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {item.discipline
                      ? copy.noEngineerFor.replace(
                          "{discipline}",
                          disciplineLabels[item.discipline as keyof typeof disciplineLabels] ?? item.discipline,
                        )
                      : copy.noEngineer}
                  </p>
                )}
              </div>
            ) : null}
            {!item.sendable && (item.state === "open" ? (
              <Button disabled={claiming === item.id} onClick={() => void claim(item.id)}>
                {claiming === item.id ? copy.claiming : copy.claimInspection}
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm">{copy.currentAssignee}: {item.current_assignee?.label ?? "—"}</p>
                {item.assignable_accounts.length ? (
                  <>
                    <label className="sr-only" htmlFor={`site-reassign-${item.id}`}>
                      {copy.chooseAssignee}
                    </label>
                    <select
                      id={`site-reassign-${item.id}`}
                      className="h-10 rounded-md border bg-background px-3 text-sm"
                      value={selectedAssignees[item.id] ?? ""}
                      onChange={(event) =>
                        setSelectedAssignees((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                    >
                      <option value="" disabled>
                        {copy.chooseAssignee}
                      </option>
                      {item.assignable_accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      disabled={claiming === item.id || !selectedAssignees[item.id]}
                      onClick={() => void reassign(item)}
                    >
                      {claiming === item.id ? copy.reassigning : copy.reassign}
                    </Button>
                  </>
                ) : null}
              </div>
            ))}
            {projectId && UUID.test(projectId) && canOpenInspections ? (
              <Button asChild variant="outline">
                <Link href={`/dashboard/site/inspections/${item.id}?contractId=${contractId}&projectId=${projectId}`}>
                  {copy.viewDetails}
                </Link>
              </Button>
            ) : null}
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
function Status({ detail, locale, title }: { detail: string; locale: DashboardLocale; title: string }) {
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}

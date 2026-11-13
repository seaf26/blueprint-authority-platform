"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type Discipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
type Pair = { upstreamDiscipline: Discipline; blockedDiscipline: Discipline };
type ResponsiblesResult =
  | { status: "ready"; items: Array<{ customerAccountId: string; label: string }> }
  | { status: "loading" | "inaccessible" | "unavailable" | "unauthenticated" };

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

function pairKey(pair: Pair): string {
  return `${pair.upstreamDiscipline}:${pair.blockedDiscipline}`;
}

export function DesignDependencyRecordForm({
  projectId,
  locale,
  pairs,
  copy,
  disciplines,
}: {
  projectId: string;
  locale: "en" | "ar";
  pairs: Pair[];
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.coordinationDependencies>;
  disciplines: Record<Discipline, string>;
}) {
  const router = useRouter();
  const initialPair = pairs[0] ?? null;
  const [selectedPair, setSelectedPair] = useState(initialPair ? pairKey(initialPair) : "");
  const [responsibles, setResponsibles] = useState<ResponsiblesResult>({ status: "loading" });
  const [responsibleId, setResponsibleId] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const commandId = useRef<string | null>(null);
  const dirtyKey = `design-dependency-record:${projectId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedCreateConfirm);
  const pair = useMemo(() => pairs.find((candidate) => pairKey(candidate) === selectedPair) ?? null, [pairs, selectedPair]);
  const upstreamOptions = useMemo(() => [...new Set(pairs.map((candidate) => candidate.upstreamDiscipline))], [pairs]);
  const blockedOptions = useMemo(
    () => pairs.filter((candidate) => candidate.upstreamDiscipline === pair?.upstreamDiscipline),
    [pair?.upstreamDiscipline, pairs],
  );

  useEffect(() => {
    setResponsibleId("");
    setMessage(null);
    commandId.current = null;
    if (!pair) {
      setResponsibles({ status: "ready", items: [] });
      return;
    }
    const controller = new AbortController();
    const query = new URLSearchParams({
      upstream_discipline: pair.upstreamDiscipline,
      blocked_discipline: pair.blockedDiscipline,
    });
    setResponsibles({ status: "loading" });
    void fetch(`/api/design/projects/${encodeURIComponent(projectId)}/dependencies/eligible-responsibles?${query}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      const body = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (response.status === 401) { setResponsibles({ status: "unauthenticated" }); return; }
      if (response.status === 404 || response.status === 403) { setResponsibles({ status: "inaccessible" }); return; }
      if (response.status !== 200 || body?.status !== "ready" || !Array.isArray(body.items)) {
        setResponsibles({ status: "unavailable" });
        return;
      }
      const ids = new Set<string>();
      const items: Array<{ customerAccountId: string; label: string }> = [];
      for (const item of body.items) {
        if (typeof item?.customerAccountId !== "string" || ids.has(item.customerAccountId) || typeof item.label !== "string") {
          setResponsibles({ status: "unavailable" });
          return;
        }
        ids.add(item.customerAccountId);
        items.push({ customerAccountId: item.customerAccountId, label: item.label });
      }
      setResponsibles({ status: "ready", items });
    }).catch(() => {
      if (!controller.signal.aborted) setResponsibles({ status: "unavailable" });
    });
    return () => controller.abort();
  }, [pair, projectId]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (!pair || pending || !trimmed || trimmed.length > 2000 || !responsibleId) return;
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.sessionExpired); return; }
    const command = commandId.current ?? crypto.randomUUID();
    commandId.current = command;
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/dependencies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          command_id: command,
          upstream_discipline: pair.upstreamDiscipline,
          blocked_discipline: pair.blockedDiscipline,
          reason: trimmed,
          responsible_customer_account_id: responsibleId,
        }),
      });
      const body = await response.json().catch(() => null);
      if ((response.status === 201 || response.status === 200) && body?.status === "recorded") {
        commandId.current = null;
        setReason("");
        clearDirty(dirtyKey);
        setMessage(copy.createSuccess);
        router.refresh();
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 403 || response.status === 404) {
        commandId.current = null;
        setMessage(copy.createDenied);
        router.refresh();
      } else if (response.status === 409) {
        commandId.current = null;
        setMessage(copy.createConflict);
        router.refresh();
      } else if (response.status === 422) {
        commandId.current = null;
        setMessage(body?.status === "ineligible" ? copy.createIneligible : copy.createInvalid);
      } else {
        setMessage(copy.createUnavailable);
      }
    } catch {
      setMessage(copy.createUnavailable);
    } finally {
      setPending(false);
    }
  }

  const responsibleItems = responsibles.status === "ready" ? responsibles.items : [];
  const submitDisabled = pending || !pair || !responsibleId || !reason.trim() || responsibles.status !== "ready" || responsibleItems.length === 0;

  return (
    <form className="space-y-4 rounded-lg border bg-muted/20 p-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} onSubmit={submit}>
      <div className="space-y-1">
        <h3 className="font-semibold">{copy.createTitle}</h3>
        <p className="text-sm text-muted-foreground">{copy.createDescription}</p>
      </div>
      {pairs.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">{copy.noRecordablePairs}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium" htmlFor={`dependency-upstream-${projectId}`}>
              <span>{copy.upstreamLabel}</span>
              <select
                id={`dependency-upstream-${projectId}`}
                value={pair?.upstreamDiscipline ?? ""}
                disabled={pending}
                className="h-10 rounded-md border bg-background px-3 text-sm"
                onChange={(event) => {
                  const next = pairs.find((candidate) => candidate.upstreamDiscipline === event.target.value);
                  if (next) setSelectedPair(pairKey(next));
                  commandId.current = null;
                  setMessage(null);
                  if (reason.trim()) markDirty(dirtyKey);
                }}
              >
                {upstreamOptions.map((option) => <option key={option} value={option}>{disciplines[option]}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-medium" htmlFor={`dependency-blocked-${projectId}`}>
              <span>{copy.blockedLabel}</span>
              <select
                id={`dependency-blocked-${projectId}`}
                value={pair?.blockedDiscipline ?? ""}
                disabled={pending}
                className="h-10 rounded-md border bg-background px-3 text-sm"
                onChange={(event) => {
                  const next = blockedOptions.find((candidate) => candidate.blockedDiscipline === event.target.value);
                  if (next) setSelectedPair(pairKey(next));
                  commandId.current = null;
                  setMessage(null);
                  if (reason.trim()) markDirty(dirtyKey);
                }}
              >
                {blockedOptions.map((option) => <option key={pairKey(option)} value={option.blockedDiscipline}>{disciplines[option.blockedDiscipline]}</option>)}
              </select>
            </label>
          </div>
          {pair ? <p className="text-xs text-muted-foreground">{disciplines[pair.upstreamDiscipline]} → {disciplines[pair.blockedDiscipline]}</p> : null}
          <label className="grid gap-2 text-sm font-medium" htmlFor={`dependency-responsible-${projectId}`}>
            <span>{copy.responsibleLabel}</span>
            <select
              id={`dependency-responsible-${projectId}`}
              value={responsibleId}
              disabled={pending || responsibles.status !== "ready" || responsibleItems.length === 0}
              required
              className="h-10 rounded-md border bg-background px-3 text-sm"
              onChange={(event) => {
                setResponsibleId(event.target.value);
                commandId.current = null;
                setMessage(null);
                if (reason.trim()) markDirty(dirtyKey);
              }}
            >
              <option value="">{responsibles.status === "loading" ? copy.loadingResponsibles : copy.chooseOption}</option>
              {responsibleItems.map((item) => <option value={item.customerAccountId} key={item.customerAccountId}>{item.label}</option>)}
            </select>
          </label>
          {responsibles.status === "ready" && responsibleItems.length === 0 ? <p className="text-sm text-muted-foreground" role="status">{copy.noResponsibles}</p> : null}
          {responsibles.status === "unavailable" || responsibles.status === "inaccessible" ? <p className="text-sm text-muted-foreground" role="status">{copy.createUnavailable}</p> : null}
          {responsibles.status === "unauthenticated" ? <p className="text-sm text-muted-foreground" role="status">{copy.sessionExpired}</p> : null}
          <label className="grid gap-2 text-sm font-medium" htmlFor={`dependency-reason-${projectId}`}>
            <span>{copy.reasonLabel}</span>
            <Textarea
              id={`dependency-reason-${projectId}`}
              value={reason}
              maxLength={2000}
              dir="auto"
              required
              disabled={pending}
              onChange={(event) => {
                const value = event.target.value;
                setReason(value);
                commandId.current = null;
                setMessage(null);
                if (value.trim()) markDirty(dirtyKey);
                else clearDirty(dirtyKey);
              }}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={submitDisabled}>{pending ? copy.createPending : copy.createAction}</Button>
            {message ? <p className="text-sm text-muted-foreground" role="status">{message}</p> : null}
          </div>
          {hasUnsavedChanges ? <p className="text-xs text-muted-foreground" role="status">{copy.unsavedChanges}</p> : null}
        </>
      )}
    </form>
  );
}

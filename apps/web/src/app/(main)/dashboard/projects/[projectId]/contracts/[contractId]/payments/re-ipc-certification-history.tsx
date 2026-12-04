"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { PaymentIpcReCertificationHistoryItem } from "@/server/auth/dashboard-data.mjs";

type HistoryResponse = { status: string; items?: PaymentIpcReCertificationHistoryItem[]; page?: number; pageSize?: number; hasNext?: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HISTORY_PAGE = 1_000_000;

/**
 * The contractual payment due date (RE certification + contract payment period), for readers of the claim's payment position.
 * Other readers, such as the Resident Engineer, see nothing here rather than a claim that payment terms are missing.
 */
function ReCertificationDueDate({ contractId, ipcVersionId, locale }: { contractId: string; ipcVersionId: string; locale: DashboardLocale }) {
  const text = onboardingMessages[locale].ipcMoney;
  const [due, setDue] = useState<{ date: string | null; days: number | null } | null>(null);

  useEffect(() => {
    let active = true;
    if (!UUID.test(ipcVersionId)) return;
    void (async () => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}/payment-due-date`, { cache: "no-store", credentials: "same-origin" });
        const body = (await response.json().catch(() => null)) as { data?: { payment_due_date?: unknown; payment_period_days?: unknown } } | null;
        if (!active || !response.ok || !body?.data) return;
        const date = body.data.payment_due_date;
        const days = body.data.payment_period_days;
        setDue({
          date: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
          days: typeof days === "number" && Number.isInteger(days) ? days : null,
        });
      } catch { /* the due date is an extra; the history stays usable without it */ }
    })();
    return () => { active = false; };
  }, [contractId, ipcVersionId]);

  if (due === null) return null;
  return (
    <p>
      <span className="text-muted-foreground">{text.dueDate}: </span>
      {due.date ? (
        <>
          <span className="font-medium">{new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${due.date}T00:00:00Z`))}</span>{" "}
          {due.days !== null ? <span className="text-muted-foreground text-xs">{text.dueHelp.replace("{days}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(due.days))}</span> : null}
        </>
      ) : (
        <span className="text-muted-foreground">{text.noDueDate}</span>
      )}
    </p>
  );
}

export function ReIpcCertificationHistory({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.reHistory;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PaymentIpcReCertificationHistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);

  const refresh = useCallback(async (alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-re-certification-history?page=${page}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as HistoryResponse | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items) || body.items.length > 100 || body.page !== page || body.pageSize !== 100 || typeof body.hasNext !== "boolean" || (page === MAX_HISTORY_PAGE && body.hasNext)) return setState("unavailable");
      setItems(body.items);
      setHasNext(body.hasNext);
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, [contractId, page]);

  useEffect(() => {
    let alive = true;
    if (!UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(() => alive);
    // An RE certification recorded in the queue on this page shows up here without a reload.
    const onCertification = () => { void refresh(() => alive); };
    window.addEventListener("payment-ipc-re-history:refresh", onCertification);
    return () => { alive = false; window.removeEventListener("payment-ipc-re-history:refresh", onCertification); };
  }, [contractId, refresh]);

  if (state === "hidden") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.inaccessible}</p>;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0 && page === 1) return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card>;

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="re-certification-history-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="re-certification-history-heading" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      {items.map((item) => (
        <Card key={item.certificationRef.recordId}>
          <CardHeader>
            <CardTitle className="text-base">{copy.certification} <bdi dir="ltr">{item.certificationRef.recordId}</bdi> · {copy.claim} <bdi dir="ltr">{item.claimRef.recordId}</bdi> v<bdi dir="ltr">{item.claimRef.businessVersion}</bdi></CardTitle>
            <CardDescription>{copy.clockOrigin} <time dateTime={item.clockStartedAt} dir="auto">{formatProjectDateTime(item.clockStartedAt, locale, timeZone)}</time></CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{copy.result}: {copy.reCertified} · {copy.certifiedQuantity}: <bdi dir="ltr">{formatQuantity(item.certifiedQuantity, locale)}</bdi></p>
            <p>{copy.contract}: <bdi dir="ltr">{item.contractRef.recordId}</bdi> · {copy.contractVersion}: <bdi dir="ltr">{item.contractRef.businessVersion}</bdi> · {copy.claimRecordVersion}: <bdi dir="ltr">{item.claimBusinessVersion}</bdi> · {copy.project}: <bdi dir="ltr">{item.projectId}</bdi></p>
            <p>{copy.qsDecision}: <bdi dir="ltr">{item.qsDecisionRef.recordId}</bdi> v<bdi dir="ltr">{item.qsDecisionRef.businessVersion}</bdi></p>
            <ReCertificationDueDate contractId={contractId} ipcVersionId={item.claimRef.recordId} locale={locale} />
          </CardContent>
        </Card>
      ))}
      <nav aria-label={copy.pagination} className="flex items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>{copy.previous}</Button>
        <span aria-live="polite" className="text-sm text-muted-foreground">{copy.page} <bdi dir="ltr">{page}</bdi></span>
        <Button type="button" variant="outline" onClick={() => setPage((current) => Math.min(MAX_HISTORY_PAGE, current + 1))} disabled={!hasNext || page >= MAX_HISTORY_PAGE}>{copy.next}</Button>
      </nav>
    </section>
  );
}

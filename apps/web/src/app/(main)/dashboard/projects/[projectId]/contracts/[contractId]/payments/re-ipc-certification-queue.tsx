"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";
import type { PendingReIpcClaim } from "@/server/auth/dashboard-data.mjs";
import { PaymentMutationStatus } from "./payment-mutation-status";

type QueueResponse = { status: string; items?: PendingReIpcClaim[] };
type Command = { fingerprint: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csrf() {
  return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
}

export function ReIpcCertificationQueue({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.re;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PendingReIpcClaim[]>([]);
  const [message, setMessage] = useState("");
  const [returnComments, setReturnComments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [expandedClaims, setExpandedClaims] = useState<Record<string, boolean> | null>(null);
  const commands = useRef<Record<string, Command>>({});
  const returnCommands = useRef<Record<string, Command>>({});

  const refresh = useCallback(
    async (alive?: () => boolean) => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/re-queue`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as QueueResponse | null;
        if (alive && !alive()) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        const nextItems = body.items;
        setItems(nextItems);
        setExpandedClaims((current) => current === null
          ? Object.fromEntries(nextItems.map((item, index) => [item.claimId, index === 0]))
          : Object.fromEntries(nextItems.map((item) => [item.claimId, current[item.claimId] ?? false])));
        setState("ready");
      } catch {
        if (!alive || alive()) setState("unavailable");
      }
    },
    [contractId],
  );

  useEffect(() => {
    let alive = true;
    if (!UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(() => alive);
    return () => {
      alive = false;
    };
  }, [contractId, refresh]);

  async function certify(item: PendingReIpcClaim) {
    const fingerprint = JSON.stringify({
      claimId: item.claimId,
      businessVersion: item.businessVersion,
      concurrencyVersion: item.concurrencyVersion,
    });
    const existing = commands.current[item.claimId];
    const commandId = existing?.fingerprint === fingerprint ? existing.id : crypto.randomUUID();
    commands.current[item.claimId] = { fingerprint, id: commandId };
    setBusy(item.claimId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/re-certify`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
          body: JSON.stringify({
            commandId,
            expectedBusinessVersion: item.businessVersion,
            expectedConcurrencyVersion: item.concurrencyVersion,
          }),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        status?: string;
        certification?: { certifiedQuantity?: string; clockStartedAt?: string };
      } | null;
      if (response.status === 403 && body?.status === "subscription-required") {
        setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      } else if (response.status === 401 || response.status === 403 || response.status === 404) {
        setState("hidden");
        setMessage(copy.contractUnavailable);
      } else if (response.status === 409) {
        delete commands.current[item.claimId];
        setMessage(copy.conflict);
        await refresh();
      } else if (
        !response.ok ||
        !["certified", "replayed"].includes(body?.status ?? "") ||
        !body?.certification?.clockStartedAt ||
        typeof body.certification.certifiedQuantity !== "string" ||
        body.certification.certifiedQuantity.length === 0
      ) {
        setMessage(copy.unconfirmed);
      } else {
        delete commands.current[item.claimId];
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(interpolate(copy.recorded, {
          quantity: body.certification.certifiedQuantity,
          date: formatProjectDateTime(body.certification.clockStartedAt, locale, timeZone),
        }));
        await refresh();
        window.dispatchEvent(new CustomEvent("payment-ipc-re-history:refresh"));
      }
    } catch {
      setMessage(copy.unconfirmed);
    } finally {
      setBusy(null);
    }
  }

  async function returnToQs(item: PendingReIpcClaim) {
    const comments = returnComments[item.claimId]?.trim() ?? "";
    if (comments.length < 5) { setMessage(copy.returnCommentsRequired); return; }
    const fingerprint = JSON.stringify({ claimId: item.claimId, businessVersion: item.businessVersion, concurrencyVersion: item.concurrencyVersion, comments });
    const existing = returnCommands.current[item.claimId];
    const commandId = existing?.fingerprint === fingerprint ? existing.id : crypto.randomUUID();
    returnCommands.current[item.claimId] = { fingerprint, id: commandId };
    setBusy(item.claimId);
    setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/return-to-qs`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body: JSON.stringify({ commandId, expectedBusinessVersion: item.businessVersion, expectedConcurrencyVersion: item.concurrencyVersion, comments }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      else if (response.status === 401 || response.status === 403 || response.status === 404) { setState("hidden"); setMessage(copy.contractUnavailable); }
      else if (response.status === 409) { delete returnCommands.current[item.claimId]; setMessage(copy.conflict); await refresh(); }
      else if (!response.ok || !["returned", "replayed"].includes(body?.status ?? "")) setMessage(copy.unconfirmed);
      else {
        delete returnCommands.current[item.claimId];
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(copy.returnedToQs);
        await refresh();
      }
    } catch { setMessage(copy.unconfirmed); }
    finally { setBusy(null); }
  }

  // Sections this account cannot use stay out of the way; only an access change during an action is explained.
  if (state === "hidden") return message ? <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{message}</p> : null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0)
    return (
      <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="re-certification-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="re-certification-heading" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
          <p className="text-muted-foreground text-sm">{copy.description}</p>
        </div>
        <Alert>
          <TriangleAlert aria-hidden="true" className="size-4" />
          <AlertTitle>{copy.paymentTermsUnavailableTitle}</AlertTitle>
          <AlertDescription>{copy.paymentTermsUnavailableDescription}</AlertDescription>
        </Alert>
        <Card><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card>
      </section>
    );

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="re-certification-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="re-certification-heading" className="text-xl font-semibold tracking-tight">
          {copy.title}
        </h2>
        <p className="text-muted-foreground text-sm">
          {copy.description}
        </p>
      </div>
      <Alert>
        <TriangleAlert aria-hidden="true" className="size-4" />
        <AlertTitle>{copy.paymentTermsUnavailableTitle}</AlertTitle>
        <AlertDescription>{copy.paymentTermsUnavailableDescription}</AlertDescription>
      </Alert>
      {items.map((item, index) => (
        <details
          key={item.claimId}
          open={expandedClaims?.[item.claimId] ?? (expandedClaims === null && index === 0)}
          onToggle={(event) => {
            const isOpen = event.currentTarget.open;
            setExpandedClaims((current) => ({ ...(current ?? {}), [item.claimId]: isOpen }));
          }}
          className="group overflow-hidden rounded-lg border bg-card shadow-sm"
        >
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block font-medium">
                {copy.claim} <ShortRef id={item.claimId} /> · {copy.version}{" "}
                <bdi dir="ltr">{item.businessVersion}</bdi>
              </span>
              <span className="block text-sm text-muted-foreground">
                {copy.submitted} <bdi dir="ltr">{formatQuantity(item.submittedQuantity, locale)}</bdi> · {copy.qsCertified}{" "}
                <bdi dir="ltr">{formatQuantity(item.certifiedQuantity, locale)}</bdi> · {copy.qsDecision}{" "}
                <time dateTime={item.qsCertifiedAt} dir="auto">
                  {formatProjectDateTime(item.qsCertifiedAt, locale, timeZone)}
                </time>
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
              {copy.reviewClaim}
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </span>
          </summary>
          <Card className="rounded-none border-0 border-t shadow-none">
          <CardContent className="space-y-4">
            <ul className="space-y-1 text-sm" aria-label={copy.qsCertifiedWorkItems}>
              {item.lines.map((line) => (
                <li key={line.workItemId} className="space-y-2">
                  <p>
                    {copy.workItem} <ShortRef id={line.workItemId} /> · {copy.claimed}{" "}
                    <bdi dir="ltr">{formatQuantity(line.submittedQuantity, locale)} {line.unit}</bdi>
                  </p>
                  <p>
                    {copy.acceptedSource} <bdi dir="ltr">{line.acceptedQuantityRef.recordId}</bdi> · {copy.version}{" "}
                    <bdi dir="ltr">{line.acceptedQuantityRef.businessVersion}</bdi> · {copy.acceptedQuantity}{" "}
                    <bdi dir="ltr">{formatQuantity(line.acceptedQuantity, locale)} {line.unit}</bdi>
                  </p>
                  {line.qsLineDecision ? (
                    <div className="rounded-md bg-muted/50 p-3 text-sm">
                      <p className="font-medium">{copy.qsLineDecision}</p>
                      <p>{copy.certifiedQuantity}: <bdi dir="ltr">{formatQuantity(line.qsLineDecision.certifiedQuantity, locale)} {line.unit}</bdi></p>
                      {line.qsLineDecision.measuredQuantity !== null ? <p>{copy.qsMeasuredQuantity}: <bdi dir="ltr">{formatQuantity(line.qsLineDecision.measuredQuantity, locale)} {line.unit}</bdi></p> : null}
                      {line.qsLineDecision.reductionReason ? <p>{copy.qsReductionReason}: <bdi dir="auto">{line.qsLineDecision.reductionReason}</bdi></p> : null}
                    </div>
                  ) : <p className="text-sm text-muted-foreground">{copy.legacyQsLineDecision}</p>}
                  {line.conditions.map((condition) => (
                    <Alert key={`${condition.responsibleCompanyId}-${condition.description}`} className="border-primary/50 bg-primary/5">
                      <TriangleAlert className="size-4" />
                      <AlertTitle>{copy.gradeBCondition}</AlertTitle>
                      <AlertDescription>
                        <bdi dir="auto">{condition.description}</bdi> {copy.conditionDoesNotBlock}
                        <span className="mt-1 block">{copy.conditionResponsibleCompany}: <ShortRef id={condition.responsibleCompanyId} /></span>
                      </AlertDescription>
                    </Alert>
                  ))}
                  {line.qsEvidenceFileVersionIds.map((fileVersionId, index) => (
                    <SiteEvidencePreview
                      key={fileVersionId}
                      closeLabel={previewCopy.closePreview}
                      downloadLabel={previewCopy.openOrDownloadFile}
                      failedLabel={previewCopy.previewFailed}
                      href={`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/lines/${encodeURIComponent(line.claimLineId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                      label={interpolate(previewCopy.evidenceFor, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1) })}
                      loadingLabel={previewCopy.previewLoading}
                      previewLabel={previewCopy.previewFile}
                      unsupportedLabel={previewCopy.previewUnsupported}
                    />
                  ))}
                </li>
              ))}
            </ul>
            <div className="space-y-2">
              <Label htmlFor={`re-return-comments-${item.claimId}`}>{copy.returnComments}</Label>
              <Textarea id={`re-return-comments-${item.claimId}`} value={returnComments[item.claimId] ?? ""}
                onChange={(event) => { setReturnComments((current) => ({ ...current, [item.claimId]: event.target.value })); delete returnCommands.current[item.claimId]; }}
                maxLength={4000} rows={3} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy === item.claimId} onClick={() => void certify(item)}>
                {busy === item.claimId ? copy.certifying : copy.certify}
              </Button>
              <Button type="button" variant="outline" disabled={busy === item.claimId} onClick={() => void returnToQs(item)}>
                {busy === item.claimId ? copy.returningToQs : copy.returnToQs}
              </Button>
            </div>
          </CardContent>
          </Card>
        </details>
      ))}
      <PaymentMutationStatus message={message} locale={locale} />
    </section>
  );
}

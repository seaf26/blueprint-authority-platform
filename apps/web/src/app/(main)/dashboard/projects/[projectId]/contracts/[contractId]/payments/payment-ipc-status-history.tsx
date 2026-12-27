"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { PaymentIpcStatusHistoryItem } from "@/server/auth/dashboard-data.mjs";

import { IpcPaymentPositionView } from "./ipc-payment-position";

type HistoryResponse = { status: string; items?: PaymentIpcStatusHistoryItem[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function PaymentIpcStatusHistory({ contractId, locale, timeZone, canSetApprovedPayable = false, contractCurrency = null, certificatesPath = null, nothingToPay = [], seesAmounts = true }: {
  contractId: string;
  locale: DashboardLocale;
  timeZone: string;
  /** The viewer may approve Owner IPC instructions, so may add a payable that an approval left out. */
  canSetApprovedPayable?: boolean;
  contractCurrency?: string | null;
  /** Set when the contract has payment rules, so each approval has a certificate page (spec 363). */
  certificatesPath?: string | null;
  /** Certificates that came to zero: there is no payment to follow. */
  nothingToPay?: readonly string[];
  /** False for roles that see only the stage of a certificate. */
  seesAmounts?: boolean;
}) {
  const copy = dashboardMessages[locale].workspace.payments.paymentHistory;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PaymentIpcStatusHistoryItem[]>([]);

  const refresh = useCallback(
    async (alive?: () => boolean) => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-status-history`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as HistoryResponse | null;
        if (alive && !alive()) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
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
    const onInstructionChange = () => void refresh(() => alive);
    window.addEventListener("payment-ipc-status-history:refresh", onInstructionChange);
    return () => {
      alive = false;
      window.removeEventListener("payment-ipc-status-history:refresh", onInstructionChange);
    };
  }, [contractId, refresh]);

  // Sections this account cannot use stay out of the way.
  if (state === "hidden") return null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0)
    return (
      <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <CardContent className="pt-6 text-sm">{copy.empty}</CardContent>
      </Card>
    );

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="payment-status-history-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="payment-status-history-heading" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      {items.map((item) => (
        <Card
          id={`ipc-payment-${item.ipcVersionRef.recordId}`}
          key={item.instructionRef.recordId}
          tabIndex={-1}
          className="scroll-mt-6 focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <CardHeader>
            <CardTitle className="text-base">
              {copy.instruction} <ShortRef id={item.instructionRef.recordId} /> · {copy.version} <bdi dir="ltr">{item.instructionRef.businessVersion}</bdi>
            </CardTitle>
            <CardDescription>
              {copy.issued} <time dateTime={item.issuedAt} dir="auto">{formatProjectDateTime(item.issuedAt, locale, timeZone)}</time>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{copy.ownerApproved}</p>
            {certificatesPath ? (
              <p>
                <Link href={`${certificatesPath}/${encodeURIComponent(item.ipcVersionRef.recordId)}`} className="text-primary underline underline-offset-4">
                  {paymentCertificateCopy[locale].open}
                </Link>
              </p>
            ) : null}
            <p>
              {copy.paymentStatusLabel}: {nothingToPay.includes(item.ipcVersionRef.recordId)
                ? paymentCertificateCopy[locale].nothingToPay
                : item.paymentStatus === "PartiallyPaid"
                ? copy.statusPartiallyPaid
                : item.paymentStatus === "Paid"
                  ? copy.statusPaid
                  : item.paymentStatus === "Unavailable"
                    ? copy.paymentUnavailableStatus
                    : copy.unpaid}
            </p>
            <p>{copy.ipcVersion} <ShortRef id={item.ipcVersionRef.recordId} /> · {copy.qsDecision} <ShortRef id={item.qsDecisionRef.recordId} /> · {copy.reCertification} <ShortRef id={item.reCertificationRef.recordId} /></p>
            {seesAmounts && !nothingToPay.includes(item.ipcVersionRef.recordId) ? (
              <IpcPaymentPositionView contractId={contractId} ipcVersionId={item.ipcVersionRef.recordId} locale={locale} timeZone={timeZone} canSetApprovedPayable={canSetApprovedPayable} contractCurrency={contractCurrency} />
            ) : null}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

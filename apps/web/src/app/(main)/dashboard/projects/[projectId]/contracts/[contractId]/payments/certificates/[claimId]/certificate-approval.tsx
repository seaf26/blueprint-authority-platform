"use client";

import { useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { FileDropInput } from "@/components/file-drop-input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor, minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import { paymentCertificateCopy } from "@/lib/i18n/payment-certificate-copy";

import {
  clearPaymentCommandId,
  fileContentFingerprint,
  paymentCsrfToken,
  stablePaymentCommandId,
} from "../../ipc-payment-command";

type Message = keyof (typeof paymentCertificateCopy)["en"]["messages"];
const MAX_MINOR = 99_999_999_999_999;
const CODES: Record<string, Message> = {
  CALCULATION_CHANGED: "changed",
  ADVANCE_UNPAID: "changed",
  PRICES_MISSING: "changed",
  AMOUNT_NOT_DIFFERENT: "same",
  REASON_REQUIRED: "reason",
  PAYABLE_SOURCE_UNAVAILABLE: "file",
  OWNER_DISPUTE_OPEN: "disputed",
  COMPANY_SUBSCRIPTION_REQUIRED: "subscription",
};

/** The owner's two choices: the calculated amount, or a different one with a reason (spec 363, section 5). */
export function CertificateApproval({
  locale,
  contractId,
  claimId,
  businessVersion,
  concurrencyVersion,
  certificateNumber,
  currency,
  calculatedMinor,
  digest,
}: {
  locale: DashboardLocale;
  contractId: string;
  claimId: string;
  businessVersion: number;
  concurrencyVersion: number;
  certificateNumber: number;
  currency: string;
  calculatedMinor: number;
  digest: string;
}) {
  const copy = paymentCertificateCopy[locale];
  const router = useRouter();
  const [different, setDifferent] = useState(false);
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const uploaded = useRef<{ fingerprint: string; id: string } | null>(null);
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(
    dashboardMessages[locale].workspace.payments.ownerQueue.leaveUnsavedConfirm,
  );
  const money = (minor: number) => formatMoneyMinor(minor, currency, locale);
  const typed = parseMoneyToMinor(amountText, currency);
  const gap = typed === null ? 0 : calculatedMinor - typed;

  function review() {
    if (typed === null || typed > MAX_MINOR) return setMessage("amount");
    if (typed === calculatedMinor) return setMessage("same");
    if (reason.trim() === "") return setMessage("reason");
    setMessage(null);
    setConfirming(typed);
  }

  /** Adds the optional file; null when it could not be added. */
  async function upload(chosen: File, csrf: string): Promise<string | null> {
    if (chosen.size < 1 || chosen.size > 20 * 1024 * 1024 || !/\.(pdf|jpe?g|png)$/i.test(chosen.name)) return null;
    const fingerprint = JSON.stringify({
      claimId,
      businessVersion,
      concurrencyVersion,
      file: await fileContentFingerprint(chosen),
    });
    if (uploaded.current?.fingerprint === fingerprint) return uploaded.current.id;
    const commandId = await stablePaymentCommandId(`payable-evidence:${claimId}`, fingerprint);
    if (!commandId) return null;
    const form = new FormData();
    form.set("businessVersion", String(businessVersion));
    form.set("expectedConcurrencyVersion", String(concurrencyVersion));
    form.set("file", chosen, chosen.name);
    const response = await fetch(
      `/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(claimId)}/evidence/approved-payable`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: form,
      },
    );
    const body = (await response.json().catch(() => null)) as { fileVersionId?: unknown } | null;
    if (!response.ok || typeof body?.fileVersionId !== "string") return null;
    uploaded.current = { fingerprint, id: body.fileVersionId };
    return body.fileVersionId;
  }

  async function approve(amountMinor: number) {
    const csrf = paymentCsrfToken();
    if (!csrf) return setMessage("unconfirmed");
    setBusy(true);
    setMessage(null);
    try {
      const facts: Record<string, unknown> = {
        expected_business_version: businessVersion,
        expected_concurrency_version: concurrencyVersion,
        calculation_digest: digest,
      };
      if (different) Object.assign(facts, { different_amount_minor: amountMinor, reason: reason.trim() });
      if (file) {
        const id = await upload(file, csrf);
        if (!id) return setMessage("file");
        facts.evidence_file_version_id = id;
      }
      // The same facts keep the same command, so pressing again after a lost connection cannot approve twice.
      const fingerprint = JSON.stringify(facts);
      const scope = `certificate-approval:${claimId}`;
      const commandId = await stablePaymentCommandId(scope, fingerprint);
      if (!commandId) return setMessage("unconfirmed");
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/payment-certificates/${encodeURIComponent(claimId)}/approve`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ command_id: commandId, ...facts }),
        },
      );
      const body = (await response.json().catch(() => null)) as { status?: string; code?: string } | null;
      if (response.ok && body?.status === "ok") {
        await clearPaymentCommandId(scope, fingerprint);
        clearDirty("certificate");
        setMessage("approved");
        router.refresh();
        return;
      }
      if (response.status >= 500 || !body) return setMessage("unconfirmed");
      await clearPaymentCommandId(scope, fingerprint);
      const known = CODES[body.code ?? ""];
      setMessage(known ?? (response.status === 409 ? "conflict" : response.status === 422 ? "amount" : "denied"));
      if (response.status === 409) router.refresh();
    } catch {
      setMessage("unconfirmed");
    } finally {
      setBusy(false);
    }
  }

  const fileField = (
    <div className="space-y-2">
      <Label htmlFor="certificate-file">{copy.file}</Label>
      <FileDropInput
        id="certificate-file"
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        disabled={busy}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <p className="text-muted-foreground text-xs">{copy.fileHint}</p>
    </div>
  );

  return (
    <div className="space-y-4">
      {different ? (
        <div className="space-y-4">
          <h3 className="font-medium">{copy.otherTitle}</h3>
          <div className="space-y-2">
            <Label htmlFor="certificate-amount">{interpolate(copy.otherAmount, { currency })}</Label>
            <Input
              id="certificate-amount"
              inputMode="decimal"
              dir="ltr"
              disabled={busy}
              value={amountText}
              onChange={(event) => {
                markDirty("certificate");
                setAmountText(event.target.value);
              }}
            />
            {typed !== null && gap !== 0 ? (
              <p
                role="status"
                className={gap < 0 ? "text-warning text-sm font-medium" : "text-muted-foreground text-sm"}
              >
                {interpolate(gap > 0 ? copy.otherLower : copy.otherHigher, { amount: money(Math.abs(gap)) })}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="certificate-reason">{copy.otherReason}</Label>
            <Textarea
              id="certificate-reason"
              dir="auto"
              rows={3}
              maxLength={2000}
              disabled={busy}
              value={reason}
              onChange={(event) => {
                markDirty("certificate");
                setReason(event.target.value);
              }}
            />
            <p className="text-muted-foreground text-xs">{copy.otherReasonHint}</p>
          </div>
          {fileField}
          <div className="flex flex-col gap-2">
            <Button type="button" disabled={busy} onClick={review}>
              {busy ? copy.sending : copy.otherSubmit}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setDifferent(false);
                setMessage(null);
                clearDirty("certificate");
              }}
            >
              {copy.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-2">
            <Button type="button" disabled={busy} onClick={() => setConfirming(Math.max(0, calculatedMinor))}>
              {busy ? copy.sending : copy.approve}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setDifferent(true);
                setMessage(null);
                if (amountText === "" && calculatedMinor > 0) setAmountText(minorToInput(calculatedMinor, currency));
              }}
            >
              {copy.approveOther}
            </Button>
          </div>
          {calculatedMinor > 0 ? fileField : null}
        </div>
      )}
      <p role="status" aria-live="polite" className="text-sm font-medium empty:hidden">
        {message ? copy.messages[message] : null}
        {message === "subscription" ? (
          <>
            {" "}
            <Link href="/dashboard/billing" className="text-primary underline underline-offset-4">
              {dashboardMessages[locale].workspace.payments.billingLink}
            </Link>
          </>
        ) : null}
      </p>
      <AlertDialog open={confirming !== null} onOpenChange={(open) => (open ? null : setConfirming(null))}>
        <AlertDialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
          <AlertDialogHeader>
            <AlertDialogTitle>{interpolate(copy.confirmTitle, { amount: money(confirming ?? 0) })}</AlertDialogTitle>
            <AlertDialogDescription>
              {interpolate(copy.confirmBody, {
                number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(certificateNumber),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const amount = confirming;
                setConfirming(null);
                if (amount !== null) void approve(amount);
              }}
            >
              {copy.confirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

"use client";

import { useState } from "react";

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
import { transferTime } from "@/lib/contract-payments.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor, minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";

import {
  clearPaymentCommandId,
  fileContentFingerprint,
  paymentCsrfToken,
  stablePaymentCommandId,
} from "../ipc-payment-command";

type Message = keyof (typeof contractPaymentCopy)["en"]["messages"];
const MAX_MINOR = 99_999_999_999_999;
const CODES: Record<string, Message> = {
  CALCULATION_CHANGED: "changed",
  MORE_THAN_UNSETTLED: "more",
  AMOUNT_EXCEEDS_BALANCE: "exceeds",
  DUPLICATE_TRANSFER: "duplicate",
  FILE_UNAVAILABLE: "file",
  VALIDATION_FAILED: "invalid",
  COMPANY_SUBSCRIPTION_REQUIRED: "subscription",
};
const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
const usable = (file: File) => file.size > 0 && file.size <= 20 * 1024 * 1024 && /\.(pdf|jpe?g|png)$/i.test(file.name);

type Base = { locale: DashboardLocale; contractId: string };

/** Sending one payment step: the same facts keep the same command, so pressing again cannot save it twice. */
function useContractCommand({ locale, contractId }: Base) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(
    dashboardMessages[locale].workspace.payments.ownerQueue.leaveUnsavedConfirm,
  );
  const api = `/api/contracts/${encodeURIComponent(contractId)}/contract-payments`;

  /** Adds one file; null when it could not be added. */
  async function upload(file: File, purpose: "guarantee" | "transfer", csrf: string): Promise<string | null> {
    if (!usable(file)) return null;
    const fingerprint = JSON.stringify({ contractId, purpose, file: await fileContentFingerprint(file) });
    const commandId = await stablePaymentCommandId(`contract-payment-file:${contractId}`, fingerprint);
    if (!commandId) return null;
    const form = new FormData();
    form.set("purpose", purpose);
    form.set("file", file, file.name);
    const response = await fetch(`${api}/files`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
      body: form,
    });
    const body = (await response.json().catch(() => null)) as { data?: { fileVersionId?: unknown } } | null;
    return response.ok && typeof body?.data?.fileVersionId === "string" ? body.data.fileVersionId : null;
  }

  async function send(
    path: string,
    facts: Record<string, unknown>,
    files?: { list: File[]; purpose: "guarantee" | "transfer"; into: (ids: string[]) => Record<string, unknown> },
  ): Promise<boolean> {
    const csrf = paymentCsrfToken();
    if (!csrf) {
      setMessage("unconfirmed");
      return false;
    }
    setBusy(true);
    setMessage(null);
    try {
      const ids: string[] = [];
      for (const file of files?.list ?? []) {
        const id = await upload(file, files?.purpose ?? "transfer", csrf);
        if (!id) {
          setMessage("file");
          return false;
        }
        ids.push(id);
      }
      const command = files && ids.length > 0 ? { ...facts, ...files.into(ids) } : facts;
      const fingerprint = JSON.stringify(command);
      const scope = `contract-payment:${path}`;
      const commandId = await stablePaymentCommandId(scope, fingerprint);
      if (!commandId) {
        setMessage("unconfirmed");
        return false;
      }
      const response = await fetch(`${api}/${path}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ command_id: commandId, ...command }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string; code?: string } | null;
      if (response.ok && body?.status === "ok") {
        await clearPaymentCommandId(scope, fingerprint);
        clearDirty("contract-payment");
        setMessage("saved");
        router.refresh();
        return true;
      }
      if (response.status >= 500 || !body) {
        setMessage("unconfirmed");
        return false;
      }
      await clearPaymentCommandId(scope, fingerprint);
      const known = CODES[body.code ?? ""];
      setMessage(known ?? (response.status === 409 ? "conflict" : response.status === 422 ? "invalid" : "denied"));
      if (response.status === 409) router.refresh();
      return false;
    } catch {
      setMessage("unconfirmed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    message,
    setMessage,
    send,
    dirty: () => markDirty("contract-payment"),
  };
}

function Status({ locale, message }: { locale: DashboardLocale; message: Message | null }) {
  return (
    <p role="status" aria-live="polite" className="text-sm font-medium empty:hidden">
      {message ? contractPaymentCopy[locale].messages[message] : null}
      {message === "subscription" ? (
        <>
          {" "}
          <Link href="/dashboard/billing" className="text-primary underline underline-offset-4">
            {dashboardMessages[locale].workspace.payments.billingLink}
          </Link>
        </>
      ) : null}
    </p>
  );
}

export function Confirm({
  locale,
  open,
  title,
  body,
  action,
  onCancel,
  onConfirm,
}: {
  locale: DashboardLocale;
  open: boolean;
  title: string;
  body: string;
  action?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const copy = contractPaymentCopy[locale];
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next ? null : onCancel())}>
      <AlertDialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{action ?? copy.confirm}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ApproveAdvance({
  locale,
  contractId,
  toPayMinor,
  currency,
}: Base & { toPayMinor: number; currency: string }) {
  const copy = contractPaymentCopy[locale];
  const { busy, message, send, dirty } = useContractCommand({ locale, contractId });
  const [file, setFile] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);
  const approve = () => {
    setConfirming(false);
    void send(
      "advance",
      { expected_to_pay_minor: toPayMinor },
      file ? { list: [file], purpose: "guarantee", into: ([id]) => ({ guarantee_file_version_id: id }) } : undefined,
    );
  };
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="advance-guarantee">{copy.guarantee}</Label>
        <FileDropInput
          id="advance-guarantee"
          type="file"
          accept={ACCEPT}
          disabled={busy}
          onChange={(event) => {
            dirty();
            setFile(event.target.files?.[0] ?? null);
          }}
        />
        <p className="text-muted-foreground text-xs">{copy.guaranteeHint}</p>
      </div>
      <Button type="button" disabled={busy} onClick={() => setConfirming(true)}>
        {busy ? copy.sending : copy.approve}
      </Button>
      <Status locale={locale} message={message} />
      <Confirm
        locale={locale}
        open={confirming}
        title={interpolate(copy.confirmApprove, { amount: formatMoneyMinor(toPayMinor, currency, locale) })}
        body={copy.confirmApproveBody}
        onCancel={() => setConfirming(false)}
        onConfirm={approve}
      />
    </div>
  );
}

/** The owner approves returning one part of the retention (spec 363, section 6). */
export function ApproveRetention({
  locale,
  contractId,
  part,
  toPayMinor,
  currency,
}: Base & { part: "completion" | "rest"; toPayMinor: number; currency: string }) {
  const copy = contractPaymentCopy[locale];
  const { busy, message, send } = useContractCommand({ locale, contractId });
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-3">
      <Button type="button" disabled={busy} onClick={() => setConfirming(true)}>
        {busy ? copy.sending : copy.approveReturn}
      </Button>
      <Status locale={locale} message={message} />
      <Confirm
        locale={locale}
        open={confirming}
        title={interpolate(copy.confirmApprove, { amount: formatMoneyMinor(toPayMinor, currency, locale) })}
        body={part === "rest" ? `${copy.confirmReturnBody} ${copy.confirmReturnRest}` : copy.confirmReturnBody}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void send("retention", { part, expected_to_pay_minor: toPayMinor });
        }}
      />
    </div>
  );
}

export function SettleForm({
  locale,
  contractId,
  unsettledMinor,
  currency,
}: Base & { unsettledMinor: number; currency: string }) {
  const copy = contractPaymentCopy[locale];
  const { busy, message, setMessage, send, dirty } = useContractCommand({ locale, contractId });
  const [amountText, setAmountText] = useState(() => minorToInput(unsettledMinor, currency));
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState<number | null>(null);

  function review() {
    const amount = parseMoneyToMinor(amountText, currency);
    if (amount === null || amount < 1 || amount > MAX_MINOR) return setMessage("amount");
    if (amount > unsettledMinor) return setMessage("more");
    if (reason.trim() === "") return setMessage("reason");
    setMessage(null);
    setConfirming(amount);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="settle-amount">{interpolate(copy.settleAmount, { currency })}</Label>
          <Input
            id="settle-amount"
            inputMode="decimal"
            dir="ltr"
            disabled={busy}
            value={amountText}
            onChange={(event) => {
              dirty();
              setAmountText(event.target.value);
            }}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="settle-reason">{copy.settleReason}</Label>
          <Textarea
            id="settle-reason"
            dir="auto"
            rows={2}
            maxLength={2000}
            disabled={busy}
            value={reason}
            onChange={(event) => {
              dirty();
              setReason(event.target.value);
            }}
          />
          <p className="text-muted-foreground text-xs">{copy.settleReasonHint}</p>
        </div>
      </div>
      <Button type="button" variant="outline" disabled={busy} onClick={review}>
        {busy ? copy.sending : copy.settle}
      </Button>
      <Status locale={locale} message={message} />
      <Confirm
        locale={locale}
        open={confirming !== null}
        title={interpolate(copy.confirmSettle, { amount: formatMoneyMinor(confirming ?? 0, currency, locale) })}
        body={copy.confirmSettleBody}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const amount = confirming;
          setConfirming(null);
          if (amount !== null) {
            void send("settlements", {
              amount_minor: amount,
              expected_unsettled_minor: unsettledMinor,
              reason: reason.trim(),
            }).then((saved) => {
              if (saved) setReason("");
            });
          }
        }}
      />
    </div>
  );
}

export function TransferForm({
  locale,
  contractId,
  paymentId,
  leftMinor,
  currency,
}: Base & { paymentId: string; leftMinor: number; currency: string }) {
  const copy = contractPaymentCopy[locale];
  const { busy, message, setMessage, send, dirty } = useContractCommand({ locale, contractId });
  const [amountText, setAmountText] = useState(() => minorToInput(leftMinor, currency));
  const [reference, setReference] = useState("");
  const [when, setWhen] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileInput, setFileInput] = useState(0);
  const id = (name: string) => `transfer-${name}-${paymentId}`;

  async function record() {
    const amount = parseMoneyToMinor(amountText, currency);
    const transferredAt = transferTime(when);
    if (amount === null || amount < 1 || amount > MAX_MINOR) return setMessage("amount");
    if (amount > leftMinor) return setMessage("exceeds");
    if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$/.test(reference.trim())) return setMessage("reference");
    if (!transferredAt) return setMessage("date");
    if (files.length < 1 || files.length > 10) return setMessage("proof");
    const saved = await send(
      `${encodeURIComponent(paymentId)}/transfers`,
      { transfer_reference: reference.trim(), amount_minor: amount, transferred_at: transferredAt },
      { list: files, purpose: "transfer", into: (ids) => ({ evidence_file_version_ids: ids }) },
    );
    if (saved) {
      setReference("");
      setWhen("");
      setFiles([]);
      setAmountText("");
      setFileInput((value) => value + 1);
    }
  }

  const changed = (set: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => {
    dirty();
    set(event.target.value);
  };

  return (
    <div className="space-y-4 rounded-md border p-4">
      <div>
        <h4 className="font-medium">{copy.recordTitle}</h4>
        <p className="text-muted-foreground text-xs">{copy.recordHint}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={id("amount")}>{interpolate(copy.amount, { currency })}</Label>
          <Input
            id={id("amount")}
            inputMode="decimal"
            dir="ltr"
            disabled={busy}
            value={amountText}
            onChange={changed(setAmountText)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={id("reference")}>{copy.reference}</Label>
          <Input
            id={id("reference")}
            dir="ltr"
            maxLength={128}
            disabled={busy}
            value={reference}
            onChange={changed(setReference)}
          />
          <p className="text-muted-foreground text-xs">{copy.referenceHint}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor={id("when")}>{copy.when}</Label>
          <Input
            id={id("when")}
            type="datetime-local"
            dir="ltr"
            disabled={busy}
            value={when}
            onChange={changed(setWhen)}
          />
          <p className="text-muted-foreground text-xs">{copy.whenHint}</p>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={id("proof")}>{copy.proof}</Label>
          <FileDropInput
            key={fileInput}
            id={id("proof")}
            type="file"
            multiple
            accept={ACCEPT}
            disabled={busy}
            onChange={(event) => {
              dirty();
              setFiles(Array.from(event.target.files ?? []));
            }}
          />
          <p className="text-muted-foreground text-xs">{copy.proofHint}</p>
        </div>
      </div>
      <Button type="button" disabled={busy} onClick={() => void record()}>
        {busy ? copy.sending : copy.record}
      </Button>
      <Status locale={locale} message={message} />
    </div>
  );
}

export function ConfirmReceipt({ locale, contractId, transferId }: Base & { transferId: string }) {
  const copy = contractPaymentCopy[locale];
  const { busy, message, send } = useContractCommand({ locale, contractId });
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-2">
      <Button type="button" size="sm" disabled={busy} onClick={() => setConfirming(true)}>
        {busy ? copy.sending : copy.confirmReceipt}
      </Button>
      <Status locale={locale} message={message} />
      <Confirm
        locale={locale}
        open={confirming}
        title={copy.confirmReceiptTitle}
        body={copy.confirmReceiptBody}
        action={copy.confirmReceiptAction}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void send(`transfers/${encodeURIComponent(transferId)}/confirm-receipt`, {});
        }}
      />
    </div>
  );
}

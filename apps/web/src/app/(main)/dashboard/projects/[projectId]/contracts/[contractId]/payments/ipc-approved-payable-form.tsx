"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import type { IpcPaymentPosition } from "@/server/auth/dashboard-data.mjs";

import {
  clearPaymentCommandId,
  fileContentFingerprint,
  paymentCsrfToken,
  stablePaymentCommandId,
} from "./ipc-payment-command";

import { FileDropInput } from "@/components/file-drop-input";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COPY = {
  en: {
    title: "Add the approved payable amount",
    explain:
      "This IPC was approved without a payable amount, so it cannot be paid yet. Add the exact net amount and its signed payment certificate. This can be done once. Whoever adds it cannot also record the payment.",
    amount: "Net payable amount",
    currency: "Currency",
    evidence: "Payment certificate (PDF, JPG or PNG)",
    submit: "Add amount",
    working: "Saving…",
    amountInvalid: "Enter a positive amount with at most two decimals.",
    currencyInvalid: "Enter a three-letter currency code, for example EGP.",
    fileRequired: "Attach the signed payment certificate.",
    fileInvalid: "The certificate must be a PDF, JPG or PNG up to 20 MB.",
    denied:
      "You can't add the amount for this IPC. Only the Owner's CEO or finance, other than the claim's contractor, QS or Resident Engineer, can.",
    conflict: "This IPC changed or already has an amount. The page has been refreshed.",
    failed: "The amount was not saved. Try again.",
    subscription: "Your company's subscription doesn't allow changes right now.",
    done: "Amount added. The payment can now be recorded by another finance person.",
  },
  ar: {
    title: "إضافة المبلغ المعتمد للصرف",
    explain:
      "تم اعتماد هذا المستخلص بدون مبلغ للصرف، لذلك لا يمكن سداده بعد. أضف صافي المبلغ بالضبط وشهادة الدفع الموقعة. يتم ذلك مرة واحدة فقط، ومن يضيف المبلغ لا يمكنه تسجيل السداد.",
    amount: "صافي المبلغ المستحق",
    currency: "العملة",
    evidence: "شهادة الدفع (PDF أو JPG أو PNG)",
    submit: "إضافة المبلغ",
    working: "جارٍ الحفظ…",
    amountInvalid: "أدخل مبلغًا موجبًا بخانتين عشريتين على الأكثر.",
    currencyInvalid: "أدخل رمز عملة من ثلاثة أحرف، مثل EGP.",
    fileRequired: "أرفق شهادة الدفع الموقعة.",
    fileInvalid: "يجب أن تكون الشهادة PDF أو JPG أو PNG بحد أقصى 20 ميجابايت.",
    denied:
      "لا يمكنك إضافة المبلغ لهذا المستخلص. يضيفه فقط الرئيس التنفيذي أو المالية لدى المالك، على ألا يكون مقاول المطالبة أو مهندس الكميات أو المهندس المقيم.",
    conflict: "تغيّر هذا المستخلص أو له مبلغ بالفعل. تم تحديث الصفحة.",
    failed: "لم يتم حفظ المبلغ. حاول مرة أخرى.",
    subscription: "اشتراك شركتك لا يسمح بالتعديلات حاليًا.",
    done: "تمت إضافة المبلغ. يمكن الآن لموظف مالية آخر تسجيل السداد.",
  },
} as const;

/** Shown to the Owner's approvers when an IPC was approved without a payable amount (payment unavailable). */
export function IpcApprovedPayableForm({
  contractId,
  ipcVersionId,
  locale,
  position,
  defaultCurrency,
}: {
  contractId: string;
  ipcVersionId: string;
  locale: DashboardLocale;
  position: IpcPaymentPosition;
  defaultCurrency: string | null;
}) {
  const copy = COPY[locale === "ar" ? "ar" : "en"];
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency ?? "EGP");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const businessVersion = position.ipcVersionRef.businessVersion;
  const expectedConcurrencyVersion = position.recordVersion;
  const base = `/api/contracts/${encodeURIComponent(contractId)}/ipc-versions/${encodeURIComponent(ipcVersionId)}`;

  async function submit() {
    const code = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      setMessage(copy.currencyInvalid);
      return;
    }
    const amountMinor = parseMoneyToMinor(amount.trim(), code);
    if (amountMinor === null || amountMinor < 1 || amountMinor > 99999999999999) {
      setMessage(copy.amountInvalid);
      return;
    }
    if (!file) {
      setMessage(copy.fileRequired);
      return;
    }
    if (file.size < 1 || file.size > 20 * 1024 * 1024 || !/\.(pdf|jpe?g|png)$/i.test(file.name)) {
      setMessage(copy.fileInvalid);
      return;
    }
    const csrf = paymentCsrfToken();
    if (!csrf) {
      setMessage(copy.failed);
      return;
    }
    setBusy(true);
    setMessage("");
    const scope = `approved-payable-set:${ipcVersionId}`;
    const fileFingerprint = await fileContentFingerprint(file);
    const uploadFingerprint = JSON.stringify({
      ipcVersionId,
      businessVersion,
      expectedConcurrencyVersion,
      file: fileFingerprint,
    });
    const uploadId = await stablePaymentCommandId(`${scope}:evidence`, uploadFingerprint);
    try {
      if (!uploadId) {
        setMessage(copy.failed);
        return;
      }
      const form = new FormData();
      form.set("businessVersion", String(businessVersion));
      form.set("expectedConcurrencyVersion", String(expectedConcurrencyVersion));
      form.set("file", file, file.name);
      const upload = await fetch(`${base}/evidence/approved-payable`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadId },
        body: form,
      });
      const uploaded = (await upload.json().catch(() => null)) as { status?: string; fileVersionId?: string } | null;
      if ([401, 403, 404].includes(upload.status)) {
        setMessage(copy.denied);
        return;
      }
      const evidenceFileVersionId = uploaded?.fileVersionId ?? "";
      if (!upload.ok || !UUID.test(evidenceFileVersionId)) {
        setMessage(copy.failed);
        return;
      }

      const fingerprint = JSON.stringify({
        ipcVersionId,
        businessVersion,
        expectedConcurrencyVersion,
        amountMinor,
        code,
        evidenceFileVersionId,
      });
      const commandId = await stablePaymentCommandId(scope, fingerprint);
      if (!commandId) {
        setMessage(copy.failed);
        return;
      }
      const response = await fetch(`${base}/commands/set-approved-payable`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: JSON.stringify({
          commandId,
          businessVersion,
          expectedConcurrencyVersion,
          amountMinor,
          currency: code,
          evidenceFileVersionId,
        }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") setMessage(copy.subscription);
      else if ([401, 403, 404].includes(response.status)) setMessage(copy.denied);
      else if (response.status === 409) {
        await clearPaymentCommandId(scope, fingerprint);
        setMessage(copy.conflict);
        window.dispatchEvent(new CustomEvent("ipc-payment-position:refresh"));
      } else if (!response.ok || !["recorded", "replayed"].includes(body?.status ?? "")) setMessage(copy.failed);
      else {
        await clearPaymentCommandId(scope, fingerprint);
        await clearPaymentCommandId(`${scope}:evidence`, uploadFingerprint);
        setMessage(copy.done);
        window.dispatchEvent(new CustomEvent("ipc-payment-position:refresh"));
        window.dispatchEvent(new CustomEvent("payment-ipc-status-history:refresh"));
      }
    } catch {
      setMessage(copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby={`approved-payable-${ipcVersionId}`}
      className="space-y-3 rounded-md border border-dashed p-3"
    >
      <h3 id={`approved-payable-${ipcVersionId}`} className="font-medium">
        {copy.title}
      </h3>
      <p className="text-xs text-muted-foreground">{copy.explain}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <div className="space-y-1">
          <Label htmlFor={`approved-payable-amount-${ipcVersionId}`}>{copy.amount}</Label>
          <Input
            id={`approved-payable-amount-${ipcVersionId}`}
            inputMode="decimal"
            dir="ltr"
            value={amount}
            disabled={busy}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`approved-payable-currency-${ipcVersionId}`}>{copy.currency}</Label>
          <Input
            id={`approved-payable-currency-${ipcVersionId}`}
            dir="ltr"
            maxLength={3}
            value={currency}
            disabled={busy}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`approved-payable-file-${ipcVersionId}`}>{copy.evidence}</Label>
        <FileDropInput
          id={`approved-payable-file-${ipcVersionId}`}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          disabled={busy}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </div>
      <Button type="button" size="sm" disabled={busy} onClick={() => void submit()}>
        {busy ? copy.working : copy.submit}
      </Button>
      {message ? (
        <Alert>
          <AlertDescription role="status">{message}</AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}

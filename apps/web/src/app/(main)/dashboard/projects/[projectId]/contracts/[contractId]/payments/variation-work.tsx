"use client";

import { type FormEvent, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor, minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { variationPaymentCopy } from "@/lib/i18n/variation-payment-copy";
import { percentText, type VariationPayment, type VariationPayments } from "@/lib/payment-certificate-rows.mjs";

import { clearPaymentCommandId, paymentCsrfToken, stablePaymentCommandId } from "./ipc-payment-command";

type Message = keyof (typeof variationPaymentCopy)["en"]["messages"];
const CODES: Record<string, Message> = {
  FORBIDDEN: "denied",
  VALUE_UNCLEAR: "value",
  CLAIM_OPEN: "open",
  PERCENT_INVALID: "percent",
  REASON_REQUIRED: "reason",
  COMPANY_SUBSCRIPTION_REQUIRED: "subscription",
};
const DONE: ReadonlySet<Message> = new Set(["claimed", "checked", "certified", "sentBack"]);

/** "37.5" -> 3750. A percentage has the same two decimals as a money amount. */
function basisPoints(text: string): number | null {
  const value = text.replace("%", "").trim();
  const parsed = value === "0" ? 0 : parseMoneyToMinor(value, "EGP");
  return parsed === null || parsed > 10000 ? null : parsed;
}

/** One step of a variation claim; a refusal is told apart from a lost connection so nothing is saved twice. */
function useVariationCommand(contractId: string, onResult: (message: Message) => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function send(path: string, body: Record<string, unknown>, done: Message, scope?: string): Promise<boolean> {
    const csrf = paymentCsrfToken();
    const fingerprint = JSON.stringify(body);
    const commandId = scope ? await stablePaymentCommandId(scope, fingerprint) : null;
    if (!csrf || (scope && !commandId)) {
      onResult("unconfirmed");
      return false;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-variation-claims${path}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(scope ? { command_id: commandId, ...body } : body),
      });
      const result = (await response.json().catch(() => null)) as { status?: string; code?: string } | null;
      if (response.status >= 500 || !result) {
        onResult("unconfirmed");
        return false;
      }
      if (scope) await clearPaymentCommandId(scope, fingerprint);
      const saved = response.ok && result.status === "ok";
      onResult(saved ? done : (CODES[result.code ?? ""] ?? (response.status === 403 ? "denied" : "conflict")));
      router.refresh();
      return saved;
    } catch {
      onResult("unconfirmed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, send };
}

/** A reason, then the claim goes back to the contractor. Also used on the certificate page by the owner. */
export function VariationSendBack({
  locale,
  contractId,
  claimId,
  onResult,
}: {
  locale: DashboardLocale;
  contractId: string;
  claimId: string;
  onResult?: (message: Message) => void;
}) {
  const copy = variationPaymentCopy[locale];
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<Message | null>(null);
  const { busy, send } = useVariationCommand(contractId, onResult ?? setMessage);
  const id = `variation-send-back-${claimId}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim() === "") return (onResult ?? setMessage)("reason");
    if (await send(`/${encodeURIComponent(claimId)}/send-back`, { reason: reason.trim() }, "sentBack")) setOpen(false);
  }

  return (
    <div className="space-y-2">
      {open ? (
        <form className="space-y-2 rounded-md border p-3" onSubmit={submit}>
          <p className="font-medium">{copy.sendBackTitle}</p>
          <p className="text-muted-foreground text-xs">{copy.sendBackHint}</p>
          <Label htmlFor={id}>{copy.reason}</Label>
          <Textarea
            id={id}
            maxLength={2000}
            disabled={busy}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" size="sm" disabled={busy}>
              {busy ? copy.saving : copy.sendBackAction}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setOpen(false)}>
              {copy.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          {copy.sendBack}
        </Button>
      )}
      {message ? (
        <p role="status" className="text-muted-foreground text-sm">
          {copy.messages[message]}
        </p>
      ) : null}
    </div>
  );
}

/** The % done: claimed by the contractor, then checked and certified, each never above the step before. */
function PercentForm({
  locale,
  contractId,
  item,
  fieldId,
  onResult,
}: {
  locale: DashboardLocale;
  contractId: string;
  item: VariationPayment;
  fieldId: string;
  onResult: (message: Message) => void;
}) {
  const copy = variationPaymentCopy[locale];
  const claim = item.claim;
  const step = claim?.can_check ? "check" : claim?.can_certify ? "certify" : "claim";
  const before =
    step === "check" ? claim?.claimed_basis_points : step === "certify" ? claim?.checked_basis_points : null;
  const [text, setText] = useState(before == null ? "" : minorToInput(before, "EGP"));
  const [reason, setReason] = useState("");
  const { busy, send } = useVariationCommand(contractId, onResult);
  const typed = basisPoints(text);
  const lower = before != null && typed !== null && typed < before;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (typed === null || (step === "claim" && typed <= item.paid_basis_points)) return onResult("percent");
    if (step === "claim") {
      await send(
        "",
        { variation_order_id: item.variation_order_id, percent_basis_points: typed },
        "claimed",
        `variation-claim:${item.variation_order_id}`,
      );
      return;
    }
    if (lower && reason.trim() === "") return onResult("reason");
    await send(
      `/${encodeURIComponent(claim?.claim_id ?? "")}/${step}`,
      { percent_basis_points: typed, ...(lower ? { reason: reason.trim() } : {}) },
      step === "check" ? "checked" : "certified",
    );
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="space-y-2">
        <Label htmlFor={fieldId}>{copy.percentDone}</Label>
        <Input
          id={fieldId}
          inputMode="decimal"
          dir="ltr"
          className="max-w-32"
          required
          disabled={busy}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="text-muted-foreground text-xs">{step === "claim" ? copy.claimHint : copy.lowerHint}</p>
      </div>
      {lower ? (
        <div className="space-y-2">
          <Label htmlFor={`${fieldId}-reason`}>{copy.reason}</Label>
          <Textarea
            id={`${fieldId}-reason`}
            maxLength={2000}
            disabled={busy}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      ) : null}
      <Button type="submit" size="sm" disabled={busy}>
        {busy
          ? copy.saving
          : step === "claim"
            ? copy.claimAction
            : step === "check"
              ? copy.checkAction
              : copy.certifyAction}
      </Button>
    </form>
  );
}

const hasAction = (item: VariationPayment) =>
  item.can_claim || Boolean(item.claim && (item.claim.can_check || item.claim.can_certify || item.claim.can_approve));

/** Approved variations and their payment claims (spec 363, part 4). "todo" shows only what waits for this reader. */
export function VariationWork({
  locale,
  contractId,
  contractPath,
  data,
  view,
}: {
  locale: DashboardLocale;
  contractId: string;
  contractPath: string;
  data: VariationPayments | null;
  view: "todo" | "all";
}) {
  const copy = variationPaymentCopy[locale];
  const [result, setResult] = useState<{ id: string; message: Message } | null>(null);
  const items = (data?.items ?? []).filter((item) => view === "all" || hasAction(item));
  // A finished step may leave nothing to do; its confirmation still has to be read.
  const confirmation = result && DONE.has(result.message) ? copy.messages[result.message] : null;
  if (!data || (items.length === 0 && !confirmation)) return null;

  const percent = (value: number) => percentText(value, locale);

  return (
    // The tabs around this card fall back to left-to-right, so it says its own direction like the cards beside it.
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{view === "todo" ? copy.todoTitle : copy.title}</CardTitle>
        <CardDescription className="max-w-3xl leading-6">{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {confirmation ? (
          <p role="status" className="font-medium">
            {confirmation}
          </p>
        ) : null}
        <ul className="divide-y">
          {items.map((item) => {
            const claim = item.claim;
            const fieldId = `variation-${view}-${item.variation_order_id}`;
            const onResult = (message: Message) => setResult({ id: item.variation_order_id, message });
            const certificate = claim
              ? `${contractPath}/payments/certificates/${encodeURIComponent(claim.claim_id)}`
              : null;
            const canEnter = item.can_claim || Boolean(claim?.can_check || claim?.can_certify);
            return (
              <li
                key={item.variation_order_id}
                // Notices open this card. The To-do tab repeats it, and an address may name only one of them.
                id={view === "all" ? `variation-payment-${item.variation_order_id}` : undefined}
                tabIndex={view === "all" ? -1 : undefined}
                className="scroll-mt-20 space-y-3 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">
                      <bdi dir="ltr">{item.item_code}</bdi> ·{" "}
                      <bdi dir="auto">{oneLanguage(item.changed_scope, locale)}</bdi>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {typeof item.value_minor === "number" ? (
                        <>
                          {copy.value}{" "}
                          <bdi dir="ltr">{formatMoneyMinor(item.value_minor, data.currency ?? null, locale)}</bdi> ·{" "}
                        </>
                      ) : null}
                      {item.paid_basis_points >= 10000
                        ? copy.paidAll
                        : interpolate(copy.paidSoFar, { percent: percent(item.paid_basis_points) })}
                    </p>
                  </div>
                  {claim ? (
                    <StatusBadge locale={locale} status={claim.stage === "returned" ? "at-risk" : "in-review"}>
                      {copy.stages[claim.stage]}
                    </StatusBadge>
                  ) : null}
                </div>
                {claim ? (
                  <ul className="text-muted-foreground space-y-1">
                    <li>{interpolate(copy.claimed, { percent: percent(claim.claimed_basis_points) })}</li>
                    {claim.checked_basis_points !== null ? (
                      <li>
                        {interpolate(copy.checked, { percent: percent(claim.checked_basis_points) })}
                        {claim.checked_reason ? <span dir="auto">: {claim.checked_reason}</span> : null}
                      </li>
                    ) : null}
                    {claim.certified_basis_points !== null ? (
                      <li>
                        {interpolate(copy.certified, { percent: percent(claim.certified_basis_points) })}
                        {claim.certified_reason ? <span dir="auto">: {claim.certified_reason}</span> : null}
                      </li>
                    ) : null}
                    {claim.returned_reason ? (
                      <li className="text-foreground" dir="auto">
                        {interpolate(copy.returnedBecause, { reason: claim.returned_reason })}
                      </li>
                    ) : null}
                  </ul>
                ) : null}
                {!item.payable ? (
                  <p>
                    {copy.unclear}{" "}
                    <a
                      href={`#variation-order-${item.variation_order_id}`}
                      className="text-primary underline underline-offset-4"
                    >
                      {copy.revise}
                    </a>
                  </p>
                ) : null}
                {canEnter ? (
                  <PercentForm
                    key={`${claim?.claim_id ?? "new"}:${claim?.stage ?? "none"}`}
                    locale={locale}
                    contractId={contractId}
                    item={item}
                    fieldId={fieldId}
                    onResult={onResult}
                  />
                ) : null}
                <div className="flex flex-wrap items-start gap-3">
                  {claim && certificate && claim.stage !== "returned" ? (
                    <Button asChild size="sm" variant={claim.can_approve ? "default" : "outline"}>
                      <Link href={certificate}>{claim.can_approve ? copy.approve : copy.openCertificate}</Link>
                    </Button>
                  ) : null}
                  {claim?.can_send_back && !claim.can_approve ? (
                    <VariationSendBack
                      locale={locale}
                      contractId={contractId}
                      claimId={claim.claim_id}
                      onResult={onResult}
                    />
                  ) : null}
                </div>
                {result?.id === item.variation_order_id && !DONE.has(result.message) ? (
                  <p role="status" className="text-muted-foreground">
                    {copy.messages[result.message]}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

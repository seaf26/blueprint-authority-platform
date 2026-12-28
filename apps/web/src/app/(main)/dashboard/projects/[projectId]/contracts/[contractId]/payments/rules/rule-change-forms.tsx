"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RequiredMark } from "@/components/ui/required-mark";
import { Textarea } from "@/components/ui/textarea";
import type { PaymentRules } from "@/lib/certificate-money.mjs";
import { percent } from "@/lib/contract-payments.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import {
  advanceMode,
  type FiguresForm,
  figuresFromForm,
  formFromFigures,
  type RuleProposal,
  type VisibleRuleState,
} from "@/lib/payment-rule-changes.mjs";

import { RulesForm } from "../../draft/payment-rules-card";
import { Confirm } from "../advance/contract-payment-forms";
import { clearPaymentCommandId, paymentCsrfToken, stablePaymentCommandId } from "../ipc-payment-command";
import { StartingFiguresList } from "./starting-figures";

type Message = keyof (typeof paymentRuleChangeCopy)["en"]["messages"];
type Base = { locale: DashboardLocale; contractId: string };
const CODES: Record<string, Message> = {
  CONTENT_CHANGED: "changed",
  OUTDATED: "outdated",
  RULES_EXCEED_WORK: "exceed",
  INVALID_RECOVERY: "recovery",
  ADVANCE_FIXED: "advanceFixed",
  VALIDATION_FAILED: "invalid",
  INVALID_FIGURES: "invalid",
  ADVANCE_TWICE: "invalid",
  COMPANY_SUBSCRIPTION_REQUIRED: "subscription",
};

/** Sends one step; the same facts keep the same command, so pressing again cannot save it twice. */
function useRuleCommand({ locale, contractId }: Base) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(
    dashboardMessages[locale].workspace.payments.ownerQueue.leaveUnsavedConfirm,
  );

  async function send(path: string, facts: Record<string, unknown>): Promise<Message | null> {
    const csrf = paymentCsrfToken();
    const scope = `payment-rules:${contractId}:${path}`;
    const fingerprint = JSON.stringify(facts);
    const commandId = await stablePaymentCommandId(scope, fingerprint);
    if (!csrf || !commandId) return "unconfirmed";
    setBusy(true);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-rules${path}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ command_id: commandId, ...facts }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string; code?: string } | null;
      if (response.status >= 500 || !body) return "unconfirmed";
      await clearPaymentCommandId(scope, fingerprint);
      if (response.ok && body.status === "ok") {
        clearDirty("payment-rules");
        router.refresh();
        return null;
      }
      if (response.status === 409) router.refresh();
      return (
        CODES[body.code ?? ""] ??
        (response.status === 409 ? "conflict" : response.status === 422 ? "invalid" : "denied")
      );
    } catch {
      return "unconfirmed";
    } finally {
      setBusy(false);
    }
  }

  return { busy, send, dirty: () => markDirty("payment-rules") };
}

/** The Procurement Manager's form: where the contract stands, then the rules (spec 363, section 7). */
export function PrepareRules({
  locale,
  contractId,
  state,
  rulesCopy,
}: Base & { state: VisibleRuleState; rulesCopy: OnboardingCopy["contractDraft"]["paymentRules"] }) {
  const copy = paymentRuleChangeCopy[locale];
  const { currency, proposal } = state;
  const { busy, send, dirty } = useRuleCommand({ locale, contractId });
  const first = state.rules_version === 0;
  // Rules that were refused or withdrawn come back filled in, so only the wrong answer is typed again.
  const again =
    proposal &&
    (proposal.status === "refused" || proposal.status === "withdrawn") &&
    proposal.replaces_rules_version === state.rules_version
      ? proposal
      : null;
  const [open, setOpen] = useState(first);
  const [figures, setFigures] = useState<FiguresForm>(() =>
    formFromFigures(again?.starting_figures ?? null, again?.rules ?? null, currency),
  );
  const mode = advanceMode(state, figures, currency);
  const answer = figuresFromForm(figures, currency);
  const counted = state.before_rules;

  async function save(rules: PaymentRules) {
    const failed = await send("", {
      expected_rules_version: state.rules_version,
      rules,
      starting_figures: first && answer.ok ? answer.figures : null,
    });
    return failed ? { ok: false, text: copy.messages[failed] } : { ok: true, text: copy.messages.prepared };
  }

  const amount = (key: "work" | "paid" | "recovered" | "held", label: string, hint?: string) => (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={`rules-${key}`}>
        {label} ({currency})
        <RequiredMark />
      </Label>
      <Input
        id={`rules-${key}`}
        inputMode="decimal"
        dir="ltr"
        aria-required
        className="bg-background dark:bg-background"
        aria-describedby={hint ? `rules-${key}-hint` : undefined}
        disabled={busy}
        value={figures[key]}
        onChange={(event) => setFigures((current) => ({ ...current, [key]: event.target.value }))}
      />
      {hint ? (
        <p id={`rules-${key}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
    </div>
  );

  if (!open) {
    return (
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {copy.startOpen}
      </Button>
    );
  }
  return (
    <div onChange={dirty}>
      <RulesForm
        above={
          <>
            {first ? (
              <section className="grid gap-4">
                <div>
                  <h3 className="font-medium text-sm">{copy.figuresTitle}</h3>
                  <p className="text-muted-foreground text-xs">{copy.figuresHint}</p>
                </div>
                {counted && counted.certificates > 0 ? (
                  <p className="rounded-md border p-3 text-sm">
                    {interpolate(copy.counted, {
                      number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(counted.certificates),
                      amount: formatMoneyMinor(counted.work_minor, currency, locale),
                    })}
                  </p>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  {amount("work", copy.work, copy.workHint)}
                  {amount("held", copy.held, copy.heldHint)}
                </div>
                <fieldset className="grid gap-2 text-sm" disabled={busy}>
                  <legend className="mb-1.5">
                    {copy.advanceQuestion}
                    <RequiredMark />
                  </legend>
                  {(
                    [
                      ["none", copy.advanceNone],
                      ["paid", copy.advancePaidBefore],
                      ["app", copy.advanceApp],
                    ] as const
                  ).map(([value, label]) => (
                    <label key={value} className="flex min-h-6 items-center gap-2">
                      <input
                        type="radio"
                        name="rules-advance"
                        value={value}
                        checked={figures.advance === value}
                        onChange={() => setFigures((current) => ({ ...current, advance: value }))}
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
                {figures.advance === "paid" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {amount("paid", copy.advancePaid)}
                    {amount("recovered", copy.recovered)}
                  </div>
                ) : null}
              </section>
            ) : state.so_far ? (
              <section className="grid gap-2">
                <h3 className="font-medium text-sm">{copy.figuresNow}</h3>
                <p className="text-muted-foreground text-xs">{copy.figuresNowHint}</p>
                <StartingFiguresList locale={locale} figures={state.so_far} currency={currency} />
              </section>
            ) : null}
            <h3 className="border-t pt-4 font-medium text-sm">{copy.rulesTitle}</h3>
          </>
        }
        locale={locale}
        copy={{
          ...rulesCopy,
          retentionNote: [
            interpolate(copy.retentionNote, { rate: percent(state.retention_basis_points, locale) }),
            mode === "fixed" ? copy.fixedAdvance : "",
          ]
            .join(" ")
            .trim(),
          exampleTitle: copy.exampleTitle,
          exampleHelp: copy.exampleHelp,
          save: copy.send,
        }}
        rules={again?.rules ?? state.rules}
        retentionBasisPoints={state.retention_basis_points}
        contractValueMinor={state.contract_value_minor}
        currency={currency}
        advanceMode={mode}
        problemAbove={first && !answer.ok ? copy.errors[answer.reason] : null}
        start={first ? (answer.ok ? answer.figures : null) : state.so_far}
        pending={busy}
        saving={copy.sending}
        onSave={save}
      />
    </div>
  );
}

/** Confirm, refuse or withdraw exactly the rules shown on the page. */
export function AnswerRules({
  locale,
  contractId,
  proposal,
  canAnswer,
  canWithdraw,
}: Base & { proposal: RuleProposal; canAnswer: boolean; canWithdraw: boolean }) {
  const copy = paymentRuleChangeCopy[locale];
  const { busy, send, dirty } = useRuleCommand({ locale, contractId });
  const [asking, setAsking] = useState<"confirm" | "withdraw" | null>(null);
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<Message | null>(null);
  const turn = proposal.status === "waiting-contractor" ? "contractor-director" : "owner-ceo";

  async function answer(step: "confirm" | "refuse" | "withdraw") {
    setAsking(null);
    if (step === "refuse" && reason.trim() === "") return setMessage("reason");
    setMessage(null);
    const failed = await send(`/${encodeURIComponent(proposal.id)}/${step}`, {
      content_digest: proposal.content_digest,
      ...(step === "refuse" ? { reason: reason.trim() } : {}),
    });
    const done = {
      confirm: turn === "contractor-director" ? "started" : "confirmed",
      refuse: "refused",
      withdraw: "withdrawn",
    } as const;
    setMessage(failed ?? done[step]);
  }

  return (
    <div className="grid gap-4 empty:hidden">
      {canAnswer || canWithdraw ? (
        <div className="flex flex-wrap gap-3">
          {canAnswer ? (
            <>
              <Button type="button" disabled={busy} onClick={() => setAsking("confirm")}>
                {busy ? copy.sending : copy.confirm}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                aria-expanded={refusing}
                onClick={() => setRefusing((current) => !current)}
              >
                {copy.refuse}
              </Button>
            </>
          ) : null}
          {canWithdraw ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking("withdraw")}>
              {busy ? copy.sending : copy.withdraw}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canAnswer && refusing ? (
        <div className="grid gap-2">
          <Label htmlFor="rules-refuse-reason">
            {copy.refuseReason}
            <RequiredMark />
          </Label>
          <Textarea
            id="rules-refuse-reason"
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
          <p className="text-muted-foreground text-xs">{copy.refuseHint}</p>
          <div>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void answer("refuse")}>
              {busy ? copy.sending : copy.refuseSend}
            </Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p role="status" aria-live="polite" className="font-medium text-sm">
          {copy.messages[message]}
          {message === "subscription" ? (
            <>
              {" "}
              <Link href="/dashboard/billing" className="text-primary underline underline-offset-4">
                {dashboardMessages[locale].workspace.payments.billingLink}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      <Confirm
        locale={locale}
        open={asking !== null}
        title={asking === "withdraw" ? copy.withdrawTitle : copy.confirmTitle}
        body={asking === "withdraw" ? copy.withdrawBody : copy.confirmBody[turn]}
        action={asking === "withdraw" ? copy.withdraw : copy.confirm}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking) void answer(asking);
        }}
      />
    </div>
  );
}

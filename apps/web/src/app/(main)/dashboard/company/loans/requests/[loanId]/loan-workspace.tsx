"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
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
import { type Loan, type LoanEntry, loanUrl } from "@/lib/company/loans";
import { monthText } from "@/lib/company/overtime";
import { dayText, momentText, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy, loanError, moneyText, monthsText } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { ReasonDialog } from "../../../leave/requests/[requestId]/reason-dialog";
import { type Message, MessageLine, tapClass } from "../../../people/form-parts";
import { Fact, LoanBadge, LoanHistory } from "../../loan-parts";
import { CheckDialog } from "./check-dialog";
import { PaidDialog, RepayDialog } from "./money-dialogs";

type Asking = "check" | "refuse" | "send-back" | "withdraw" | "pay" | "undo-paid" | "repay" | { takeOut: string };

/** One loan and the one step that is next. Every other step is a quieter button. */
export function LoanWorkspace({ initial, locale }: { readonly initial: Loan; readonly locale: DashboardLocale }) {
  const copy = companyLoansCopy[locale];
  const router = useRouter();
  const [loan, setLoan] = useState(initial);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  const [mustSee, setMustSee] = useState(false);
  useEffect(() => setLoan(initial), [initial]);

  function open(next: Asking) {
    setMessage(null);
    setMustSee(false);
    setAsking(next);
  }

  /** Sends one step. The answer is the loan as it now is; a problem comes back as a sentence. */
  async function step(
    action: string,
    body: Record<string, unknown>,
    done: string | ((next: Loan) => string),
  ): Promise<string | null> {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<Loan>(`${loanUrl(loan.id)}/${action}`, "POST", {
      ...body,
      recordVersion: loan.recordVersion,
    });
    setPending(false);
    if (result.ok) {
      setLoan(result.data);
      setAsking(null);
      setMessage({ kind: "ok", text: typeof done === "string" ? done : done(result.data) });
      return null;
    }
    if (result.code === "LIMIT_NOT_SEEN") setMustSee(true);
    // Somebody was faster: the latest is read behind the message.
    if (result.code === "VERSION_CONFLICT" || result.status === 404) router.refresh();
    return loanError(copy, result.status, result.code);
  }

  /** The steps without a form: a problem is shown on the page. */
  async function now(action: string, done: string) {
    setAsking(null);
    const problem = await step(action, {}, done);
    if (problem) setMessage({ kind: "error", text: problem });
  }

  /** The steps that need a few words. */
  function withWords() {
    if (asking === null) return null;
    if (typeof asking === "object")
      return {
        title: copy.takeOut,
        action: copy.takeOutShort,
        hint: copy.takeOutHint,
        send: (reason: string) => step("take-out", { entryId: asking.takeOut, reason }, copy.takenOutDone),
      };
    if (asking === "refuse")
      return {
        title: copy.refuse,
        action: copy.refuse,
        hint: copy.refuseHint,
        send: (reason: string) => step("refuse", { reason }, copy.refusedDone),
      };
    if (asking === "send-back")
      return {
        title: copy.sendBack,
        action: copy.sendBack,
        hint: copy.sendBackHint,
        send: (reason: string) => step("send-back", { reason }, copy.sentBackDone),
      };
    if (asking === "undo-paid")
      return {
        title: copy.undoPaid,
        action: copy.undoPaid,
        hint: copy.undoPaidHint,
        send: (reason: string) => step("undo-paid", { reason }, copy.undonePaid),
      };
    return null;
  }

  const words = withWords();
  const isPaid = loan.state === "running" || loan.state === "closed";
  const quiet: [Asking, boolean, string][] = [
    ["send-back", loan.maySendBack, copy.sendBack],
    ["refuse", loan.mayRefuse, copy.refuse],
    ["withdraw", loan.mayWithdraw, copy.withdraw],
    ["undo-paid", loan.mayUndoPaid, copy.undoPaid],
  ];
  const mayStep = loan.mayCheck || loan.mayApprove || loan.mayPay || loan.mayRecord;

  return (
    <>
      <MessageLine message={message} />
      <PageSection action={<LoanBadge locale={locale} state={loan.state} />} title={copy.facts}>
        <div className="grid gap-4">
          <Facts loan={loan} locale={locale} />
          {loan.waitsFor.length > 0 && !mayStep ? (
            <p className="text-sm">
              <bdi>{fill(copy.waitsFor, { who: joinFacts(loan.waitsFor, locale) })}</bdi>
            </p>
          ) : null}
          {loan.hasLeft ? <p className="text-warning text-sm">{copy.hasLeft}</p> : null}
          {loan.mayCheck && !loan.hasRules ? <p className="text-warning text-sm">{copy.noLimitYet}</p> : null}
          <div className="flex flex-wrap gap-2 empty:hidden">
            {loan.mayCheck && loan.hasRules ? (
              <Button type="button" className={tapClass} disabled={pending} onClick={() => open("check")}>
                {copy.check}
              </Button>
            ) : null}
            {loan.mayApprove ? (
              <Button
                type="button"
                className={tapClass}
                disabled={pending}
                onClick={() => void now("approve", copy.approvedDone)}
              >
                {copy.approve}
              </Button>
            ) : null}
            {loan.mayPay ? (
              <Button type="button" className={tapClass} disabled={pending} onClick={() => open("pay")}>
                {copy.recordPaid}
              </Button>
            ) : null}
            {loan.mayRecord ? (
              <Button type="button" className={tapClass} disabled={pending} onClick={() => open("repay")}>
                {copy.record}
              </Button>
            ) : null}
            {quiet.map(([id, may, label]) =>
              may ? (
                <Button
                  key={label}
                  type="button"
                  className={tapClass}
                  disabled={pending}
                  variant="outline"
                  onClick={() => open(id)}
                >
                  {label}
                </Button>
              ) : null,
            )}
          </div>
        </div>
      </PageSection>

      {isPaid ? (
        <PageSection title={copy.entries}>
          {loan.entries.length > 0 ? (
            <ul className="grid gap-3 text-sm">
              {loan.entries.map((entry) => (
                <EntryLine
                  key={entry.id}
                  entry={entry}
                  locale={locale}
                  pending={pending}
                  onTakeOut={loan.mayTakeOut && !entry.takenOut ? () => open({ takeOut: entry.id }) : undefined}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm">{copy.noEntries}</p>
          )}
        </PageSection>
      ) : null}
      {loan.coming.length > 0 ? (
        <PageSection title={copy.coming}>
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {loan.coming.map(({ month, amountMinor, othersMinor }) => (
              <li key={month} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b pb-2">
                <span>{monthText(month, locale)}</span>
                <span className="font-medium">{moneyText(amountMinor, locale)}</span>
                {othersMinor > 0 && !loan.isMe ? (
                  <span className="text-muted-foreground w-full text-xs">
                    {fill(copy.withOthers, { total: moneyText(amountMinor + othersMinor, locale) })}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}
      <LoanHistory locale={locale} steps={loan.history} />

      {asking === "check" ? (
        <CheckDialog
          loan={loan}
          locale={locale}
          onClose={() => setAsking(null)}
          onSend={(plan) => step("check", plan, copy.checkedDone)}
        />
      ) : null}
      {asking === "pay" ? (
        <PaidDialog
          loan={loan}
          locale={locale}
          onClose={() => setAsking(null)}
          onSend={(paidOn) => step("pay", { paidOn }, copy.paidDone)}
        />
      ) : null}
      {asking === "repay" ? (
        <RepayDialog
          loan={loan}
          locale={locale}
          mustSee={mustSee}
          onClose={() => setAsking(null)}
          onSend={(entry) =>
            step("repay", { entry }, (next) => (next.state === "closed" ? copy.finished : copy.recorded))
          }
        />
      ) : null}
      {words ? (
        <ReasonDialog
          action={words.action}
          hint={words.hint}
          locale={locale}
          title={words.title}
          onClose={() => setAsking(null)}
          onSend={words.send}
        />
      ) : null}
      <AlertDialog open={asking === "withdraw"} onOpenChange={(next) => !next && setAsking(null)}>
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.withdrawTitle}</AlertDialogTitle>
            <AlertDialogDescription>{copy.withdrawText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={tapClass}>{copy.close}</AlertDialogCancel>
            <AlertDialogAction className={tapClass} onClick={() => void now("withdraw", copy.withdrawnDone)}>
              {copy.withdraw}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** The figures, the plan, and the words written with it. */
function Facts({ loan, locale }: { readonly loan: Loan; readonly locale: DashboardLocale }) {
  const copy = companyLoansCopy[locale];
  const isPaid = loan.state === "running" || loan.state === "closed";
  const isWaiting = loan.state === "asked" || loan.state === "checked" || loan.state === "approved";
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      <Fact label={copy.amount}>
        <strong>{moneyText(loan.amountMinor, locale)}</strong>
      </Fact>
      {isPaid ? (
        <Fact label={copy.left}>
          <strong>{moneyText(loan.leftMinor, locale)}</strong>
        </Fact>
      ) : null}
      {isPaid ? <Fact label={copy.repaid}>{moneyText(loan.repaidMinor, locale)}</Fact> : null}
      <Fact label={copy.askedMonths}>{monthsText(loan.askedMonths, locale)}</Fact>
      {loan.firstMonth ? (
        <Fact label={copy.plan}>
          {fill(loan.months === 1 ? copy.planOnce : copy.planLine, {
            amount: moneyText(loan.instalmentMinor, locale),
            months: monthsText(loan.months, locale),
            month: monthText(loan.firstMonth, locale),
          })}
        </Fact>
      ) : null}
      {loan.paidOn ? <Fact label={copy.paidOn}>{dayText(loan.paidOn, locale)}</Fact> : null}
      {loan.payMinor === null ? null : <Fact label={copy.payLabel}>{moneyText(loan.payMinor, locale)}</Fact>}
      {loan.mostMinor === null || !isWaiting ? null : (
        <Fact label={copy.most}>{moneyText(loan.mostMinor, locale)}</Fact>
      )}
      {loan.reason ? (
        <Fact label={copy.reasonLabel}>
          <bdi>{loan.reason}</bdi>
        </Fact>
      ) : null}
      <Fact label={copy.asked}>{momentText(loan.askedAt, locale)}</Fact>
      {loan.answer ? (
        <Fact label={loan.state === "refused" ? copy.answerLabels.refused : copy.answerLabels.back}>
          <bdi>{loan.answer}</bdi>
        </Fact>
      ) : null}
    </dl>
  );
}

/** A wrong entry stays in the list, crossed out in words and not only by colour. */
function EntryLine({
  entry,
  locale,
  pending,
  onTakeOut,
}: {
  readonly entry: LoanEntry;
  readonly locale: DashboardLocale;
  readonly pending: boolean;
  readonly onTakeOut?: () => void;
}) {
  const copy = companyLoansCopy[locale];
  const what = fill(copy.entryKinds[entry.kind], {
    month: entry.month ? monthText(entry.month, locale) : "",
    day: entry.day ? dayText(entry.day, locale) : "",
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
      <div className="grid min-w-0 gap-0.5">
        <p className={entry.takenOut ? "line-through" : undefined}>
          {entry.kind === "skipped" ? what : joinFacts([moneyText(entry.amountMinor, locale), what], locale)}
        </p>
        <p className="text-muted-foreground text-xs">
          <bdi>
            {joinFacts(
              [
                ...(entry.takenOut ? [copy.takenOut] : []),
                fill(copy.enteredBy, { who: entry.enteredBy ?? copy.someone }),
              ],
              locale,
            )}
          </bdi>
        </p>
      </div>
      {onTakeOut ? (
        <Button
          type="button"
          aria-label={`${copy.takeOutShort}: ${what}`}
          className={tapClass}
          disabled={pending}
          variant="outline"
          onClick={onTakeOut}
        >
          {copy.takeOutShort}
        </Button>
      ) : null}
    </li>
  );
}

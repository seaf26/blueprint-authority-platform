"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { LOANS_API, type LoanRules, type LoanRulesEntry } from "@/lib/company/loans";
import { sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy, loanError, moneyText, shareText } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../../people/form-parts";
import { RulesDialog } from "./rules-dialog";

const BADGE: Record<LoanRulesEntry["state"], StatusKey> = {
  waiting: "in-review",
  confirmed: "approved",
  refused: "rejected",
  replaced: "pending",
};

export function RulesWorkspace({ initial, locale }: { readonly initial: LoanRules; readonly locale: DashboardLocale }) {
  const copy = companyLoansCopy[locale];
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setData(initial), [initial]);
  const inForce = data.entries.find(({ id }) => id === data.inForceId);
  const waiting = data.entries.find(({ state }) => state === "waiting");
  const others = data.entries.filter((entry) => entry !== inForce && entry !== waiting);

  async function decide(entry: LoanRulesEntry, confirm: boolean) {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<LoanRules>(`${LOANS_API}/rules/${entry.id}/decide`, "POST", {
      confirm,
      recordVersion: entry.recordVersion,
    });
    setPending(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: loanError(copy, result.status, result.code) });
      return router.refresh();
    }
    setData(result.data);
    setMessage({ kind: "ok", text: confirm ? copy.rulesConfirmed : copy.rulesRefused });
  }

  return (
    <PageSection
      title={copy.rulesTab}
      action={
        data.canEnter ? (
          <Button
            type="button"
            className={tapClass}
            disabled={pending}
            onClick={() => {
              setMessage(null);
              setEditing(true);
            }}
          >
            {data.entries.length > 0 ? copy.changeRules : copy.enterRules}
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4">
        <p className="bg-info-bg text-info rounded-md px-3 py-2 text-sm">{copy.adviser}</p>
        {data.hasDirector ? null : <p className="text-warning text-sm">{copy.noDirector}</p>}
        <MessageLine message={message} />
        {inForce ? null : <p className="text-sm">{copy.noLimit}</p>}
        {inForce ? (
          <div className="grid gap-3 rounded-lg border p-3">
            <div>
              <StatusBadge status="approved">{copy.counting}</StatusBadge>
            </div>
            <Entry entry={inForce} locale={locale} />
          </div>
        ) : null}
        {waiting ? (
          <div className="bg-muted/40 grid gap-3 rounded-lg border p-3">
            <div>
              <StatusBadge status={BADGE.waiting}>{copy.entryStates.waiting}</StatusBadge>
            </div>
            <Entry entry={waiting} locale={locale} />
            {waiting.mayDecide ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className={tapClass}
                  disabled={pending}
                  onClick={() => void decide(waiting, true)}
                >
                  {copy.confirmRules}
                </Button>
                <Button
                  type="button"
                  className={tapClass}
                  disabled={pending}
                  variant="outline"
                  onClick={() => void decide(waiting, false)}
                >
                  {copy.refuseRules}
                </Button>
              </div>
            ) : data.canDecide ? (
              <p className="text-muted-foreground text-xs">{copy.ownEntry}</p>
            ) : null}
          </div>
        ) : null}
        {others.length > 0 ? (
          <details>
            <summary className="text-muted-foreground cursor-pointer py-1 text-sm">{copy.earlier}</summary>
            <ul className="grid gap-3 pt-2">
              {others.map((entry) => (
                <li key={entry.id} className="grid gap-3 rounded-lg border p-3">
                  <div>
                    <StatusBadge status={BADGE[entry.state]}>{copy.entryStates[entry.state]}</StatusBadge>
                  </div>
                  <Entry entry={entry} locale={locale} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      {editing ? (
        <RulesDialog
          before={waiting ?? inForce ?? null}
          locale={locale}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            setData(next);
            setEditing(false);
            setMessage({ kind: "ok", text: copy.rulesEntered });
          }}
        />
      ) : null}
    </PageSection>
  );
}

/** What was entered, by whom, and who decided. */
function Entry({ entry, locale }: { readonly entry: LoanRulesEntry; readonly locale: DashboardLocale }) {
  const copy = companyLoansCopy[locale];
  return (
    <div className="grid gap-2 text-sm">
      {entry.mostShare === null ? null : (
        <p className="font-semibold">{fill(copy.shareLine, { share: shareText(entry.mostShare, locale) })}</p>
      )}
      {entry.mostMinor === null ? null : (
        <p className="font-semibold">{fill(copy.amountLine, { amount: moneyText(entry.mostMinor, locale) })}</p>
      )}
      {entry.mostShare !== null && entry.mostMinor !== null ? <p>{copy.smaller}</p> : null}
      <p className="text-muted-foreground text-xs">
        <bdi>
          {joinFacts(
            [
              fill(copy.enteredBy, { who: entry.enteredBy ?? copy.someone }),
              ...(entry.state === "confirmed" || entry.state === "refused"
                ? [
                    fill(entry.state === "confirmed" ? copy.confirmedBy : copy.refusedBy, {
                      who: entry.decidedBy ?? copy.someone,
                    }),
                  ]
                : []),
            ],
            locale,
          )}
        </bdi>
      </p>
    </div>
  );
}

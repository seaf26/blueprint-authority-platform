"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { monthText, OVERTIME_API, type OvertimeRules, type OvertimeRulesEntry } from "@/lib/company/overtime";
import { sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, overtimeError, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../../people/form-parts";
import { clockRange } from "../overtime-parts";
import { RulesDialog } from "./rules-dialog";

const BADGE: Record<OvertimeRulesEntry["state"], StatusKey> = {
  waiting: "in-review",
  confirmed: "approved",
  refused: "rejected",
  replaced: "pending",
};

export function RulesWorkspace({
  initial,
  locale,
}: {
  readonly initial: OvertimeRules;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setData(initial), [initial]);
  const inForce = data.entries.find(({ id }) => id === data.inForceId);
  const waiting = data.entries.find(({ state }) => state === "waiting");
  const others = data.entries.filter((entry) => entry !== inForce && entry !== waiting);

  async function decide(entry: OvertimeRulesEntry, confirm: boolean) {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<OvertimeRules>(`${OVERTIME_API}/rules/${entry.id}/decide`, "POST", {
      confirm,
      recordVersion: entry.recordVersion,
    });
    setPending(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: overtimeError(copy, result.status, result.code) });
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
        {data.entries.length === 0 ? <p className="text-sm">{copy.noRulesYet}</p> : null}
        {inForce ? null : <p className="text-sm">{copy.noRulesHr}</p>}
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
          thisMonth={data.thisMonth}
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

/** What was entered, by whom, and who decided. A rate that is not entered says so. */
function Entry({ entry, locale }: { readonly entry: OvertimeRulesEntry; readonly locale: DashboardLocale }) {
  const copy = companyOvertimeCopy[locale];
  const percent = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "percent" });
  const facts: [string, string][] = [
    [copy.night, entry.nightFrom && entry.nightTo ? clockRange(entry.nightFrom, entry.nightTo, locale) : copy.noNight],
    [
      copy.most,
      joinFacts(
        (["mostDay", "mostMonth", "mostYear"] as const).flatMap((key) => {
          const minutes = entry[key];
          return minutes === null ? [] : [fill(copy.mostLines[key], { time: timeText(minutes, locale) })];
        }),
        locale,
      ),
    ],
    [copy.extraTime, fill(copy.extraFromLine, { time: timeText(entry.extraFrom, locale) })],
    ...(["dayRate", "nightRate", "restRate", "holidayRate"] as const)
      .filter((key) => key !== "nightRate" || entry.nightFrom !== null)
      .map((key): [string, string] => {
        const rate = entry[key];
        return [`${copy.ratesLine}: ${copy.rates[key]}`, rate === null ? copy.noRate : percent.format(rate / 100)];
      }),
  ];
  return (
    <div className="grid gap-3 text-sm">
      <p className="font-semibold">{fill(copy.startsFrom, { month: monthText(entry.fromMonth, locale) })}</p>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="grid min-w-0 content-start gap-0.5">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd>
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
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

"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  LEAVE_API,
  type LeaveTypeEntry,
  type LeaveTypeInput,
  type LeaveTypes,
  nameOf,
  weekdayNames,
  yearText,
} from "@/lib/company/leave";
import { sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays, leaveError } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../../people/form-parts";
import { TypeDialog } from "./type-dialog";

const BADGE: Record<LeaveTypeEntry["state"], StatusKey> = {
  waiting: "in-review",
  confirmed: "approved",
  refused: "rejected",
  replaced: "pending",
};

export function TypesWorkspace({
  initial,
  locale,
}: {
  readonly initial: LeaveTypes;
  readonly locale: DashboardLocale;
}) {
  const copy = companyLeaveCopy[locale];
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState<{ typeId: string | null; before: LeaveTypeInput | null } | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setData(initial), [initial]);

  async function decide(entry: LeaveTypeEntry, confirm: boolean) {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<LeaveTypes>(`${LEAVE_API}/types/${entry.id}/decide`, "POST", {
      confirm,
      recordVersion: entry.recordVersion,
    });
    setPending(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: leaveError(copy, result.status, result.code) });
      return router.refresh();
    }
    setData(result.data);
    setMessage({ kind: "ok", text: confirm ? copy.typeConfirmed : copy.typeRefused });
  }

  return (
    <PageSection
      title={copy.typesTab}
      action={
        data.canEnter ? (
          <Button
            type="button"
            className={tapClass}
            onClick={() => {
              setMessage(null);
              setEditing({ typeId: null, before: null });
            }}
          >
            {copy.addType}
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4">
        <p className="bg-info-bg text-info rounded-md px-3 py-2 text-sm">{copy.adviser}</p>
        {data.hasDirector ? null : <p className="text-warning text-sm">{copy.noDirector}</p>}
        <MessageLine message={message} />
        {data.types.length === 0 ? (
          <p className="text-sm">
            {copy.noTypesYet} {data.canEnter ? copy.noTypesHr : null}
          </p>
        ) : null}
        <ul className="grid gap-3 lg:grid-cols-2 empty:hidden">
          {data.types.map((type) => {
            const inForce = type.entries.find(({ id }) => id === type.inForceId);
            const waiting = type.entries.find(({ state }) => state === "waiting");
            const shown = inForce ?? waiting ?? type.entries[0];
            if (!shown) return null;
            const others = type.entries.filter((entry) => entry !== inForce && entry !== waiting);
            return (
              <li key={type.id} className="grid content-start gap-3 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 text-sm font-semibold break-words">
                    <bdi>{nameOf(shown, locale)}</bdi>
                  </p>
                  <StatusBadge status={inForce ? "approved" : "pending"}>
                    {inForce ? copy.counting : copy.notCounting}
                  </StatusBadge>
                </div>
                {inForce ? <Entry entry={inForce} locale={locale} /> : null}
                {waiting ? (
                  <div className="bg-muted/40 grid gap-3 rounded-md p-3">
                    <Entry withState entry={waiting} knownAs={nameOf(shown, locale)} locale={locale} />
                    {waiting.mayDecide ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          className={tapClass}
                          disabled={pending}
                          onClick={() => void decide(waiting, true)}
                        >
                          {copy.confirmType}
                        </Button>
                        <Button
                          type="button"
                          className={tapClass}
                          disabled={pending}
                          variant="outline"
                          onClick={() => void decide(waiting, false)}
                        >
                          {copy.refuseType}
                        </Button>
                      </div>
                    ) : data.canDecide ? (
                      <p className="text-muted-foreground text-xs">{copy.ownEntry}</p>
                    ) : null}
                  </div>
                ) : null}
                {data.canEnter ? (
                  <Button
                    type="button"
                    aria-label={`${copy.changeType}: ${nameOf(shown, locale)}`}
                    className={`${tapClass} w-fit`}
                    disabled={pending}
                    variant="outline"
                    onClick={() => {
                      setMessage(null);
                      setEditing({ typeId: type.id, before: waiting ?? shown });
                    }}
                  >
                    {copy.changeType}
                  </Button>
                ) : null}
                {others.length > 0 ? (
                  <details>
                    <summary className="text-muted-foreground cursor-pointer py-1 text-sm">{copy.earlier}</summary>
                    <ul className="grid gap-3 pt-2">
                      {others.map((entry) => (
                        <li key={entry.id}>
                          <Entry withState entry={entry} knownAs={nameOf(shown, locale)} locale={locale} />
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {editing ? (
        <TypeDialog
          before={editing.before}
          locale={locale}
          thisYear={data.thisYear}
          typeId={editing.typeId}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setData(next);
            setEditing(null);
            setMessage({ kind: "ok", text: copy.typeEntered });
          }}
        />
      ) : null}
    </PageSection>
  );
}

/** What was entered, by whom, and who decided. */
function Entry({
  entry,
  locale,
  withState,
  knownAs,
}: {
  readonly entry: LeaveTypeEntry;
  readonly locale: DashboardLocale;
  readonly withState?: boolean;
  /** The name above it: repeated only when this entry changes it. */
  readonly knownAs?: string;
}) {
  const copy = companyLeaveCopy[locale];
  const names = weekdayNames(locale);
  const facts = [
    entry.daysPerYear === null ? copy.noLimit : fill(copy.daysAYear, { days: leaveDays(entry.daysPerYear, locale) }),
    fill(copy.fromYear, { year: yearText(entry.fromYear, locale) }),
    ...(entry.asksPaper ? [copy.withPaper] : []),
    ...(entry.isOffered ? [] : [copy.notOffered]),
  ];
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {withState ? <StatusBadge status={BADGE[entry.state]}>{copy.entryStates[entry.state]}</StatusBadge> : null}
        <span>
          <bdi>
            {joinFacts(
              [...(knownAs && knownAs !== nameOf(entry, locale) ? [nameOf(entry, locale)] : []), ...facts],
              locale,
            )}
          </bdi>
        </span>
      </div>
      <p className="text-muted-foreground text-xs">
        {entry.uncountedWeekdays.length > 0
          ? fill(copy.uncounted, {
              days: joinFacts(
                entry.uncountedWeekdays.map((day) => names[day]),
                locale,
              ),
            })
          : copy.everyDayCounts}
      </p>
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

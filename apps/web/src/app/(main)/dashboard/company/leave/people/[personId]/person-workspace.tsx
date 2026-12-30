"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { LEAVE_API, type LeavePerson, leavePersonPage, nameOf, yearText } from "@/lib/company/leave";
import { dayText, momentText, personJob, personName, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays, leaveError } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormField, fieldClass, type Message, MessageLine, tapClass } from "../../../people/form-parts";
import { AskDialog } from "../../ask-dialog";
import { leftText } from "../../leave-parts";
import { YearLinks } from "../year-links";
import { DaysDialog } from "./days-dialog";

export function PersonWorkspace({
  initial,
  isHr,
  locale,
}: {
  readonly initial: LeavePerson;
  readonly isHr: boolean;
  readonly locale: DashboardLocale;
}) {
  const copy = companyLeaveCopy[locale];
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [changing, setChanging] = useState<{ typeId: string; kind: "set" | "add" } | null>(null);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  useEffect(() => setData(initial), [initial]);
  const { person } = data;
  const types = data.types.filter((type) => type.isOffered || type.taken > 0 || type.lines.length > 0);
  const missing = types.some((type) => type.hasAmount && type.left === null);

  return (
    <>
      <YearLinks
        href={(year) => leavePersonPage(person.id, year)}
        locale={locale}
        thisYear={data.thisYear}
        year={data.year}
      />
      <MessageLine message={message} />
      <PageSection
        title={fill(copy.daysTitle, { year: yearText(data.year, locale) })}
        action={
          isHr && data.mayChange && types.some((type) => type.isOffered) ? (
            <Button type="button" className={tapClass} variant="outline" onClick={() => setAsking(true)}>
              {copy.requestForThem}
            </Button>
          ) : undefined
        }
      >
        <div className="grid gap-4">
          <p className="text-sm">
            {person.startedOn ? fill(copy.startedOn, { day: dayText(person.startedOn, locale) }) : copy.startUnknown}
          </p>
          {missing ? (
            <p className="bg-warning-bg text-warning rounded-md px-3 py-2 text-sm">
              {fill(copy.notGuessed, { year: yearText(data.year, locale) })}
            </p>
          ) : null}
          {data.mayChange ? null : <p className="text-muted-foreground text-sm">{copy.notYours}</p>}
          {types.length === 0 ? <p className="text-sm">{copy.noTypes}</p> : null}
          <ul className="grid gap-3 lg:grid-cols-2 empty:hidden">
            {types.map((type) => (
              <li key={type.typeId} className="grid content-start gap-3 rounded-lg border p-3 text-sm">
                <div className="grid gap-0.5">
                  <span className="font-semibold">
                    <bdi>{nameOf(type, locale)}</bdi>
                  </span>
                  <span>{leftText(type, locale)}</span>
                </div>
                <ul className="text-muted-foreground grid gap-0.5 text-xs">
                  {type.yearDays === null ? null : (
                    <li>{fill(copy.ofYear, { count: leaveDays(type.yearDays, locale) })}</li>
                  )}
                  {type.added === 0 ? null : <li>{fill(copy.addedLine, { count: leaveDays(type.added, locale) })}</li>}
                  <li>{fill(copy.takenLine, { count: leaveDays(type.taken, locale) })}</li>
                  {type.waiting === 0 ? null : (
                    <li>{fill(copy.waitingLine, { count: leaveDays(type.waiting, locale) })}</li>
                  )}
                </ul>
                {data.mayChange && type.hasAmount ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className={tapClass}
                      variant={type.left === null ? "default" : "outline"}
                      onClick={() => setChanging({ typeId: type.typeId, kind: "set" })}
                    >
                      {copy.setDays}
                    </Button>
                    {type.left === null ? null : (
                      <Button
                        type="button"
                        className={tapClass}
                        variant="outline"
                        onClick={() => setChanging({ typeId: type.typeId, kind: "add" })}
                      >
                        {copy.addDays}
                      </Button>
                    )}
                  </div>
                ) : null}
                {type.lines.length > 0 ? (
                  <details>
                    <summary className="text-muted-foreground cursor-pointer py-1">{copy.dayLines}</summary>
                    <ul className="grid gap-3 pt-2">
                      {type.lines.map((line) => (
                        <li key={line.id} className="grid gap-0.5">
                          <span className="font-medium">
                            {fill(line.kind === "set" ? copy.setLine : line.days < 0 ? copy.offLine : copy.addLine, {
                              count: leaveDays(Math.abs(line.days), locale),
                            })}
                          </span>
                          <bdi className="break-words">{line.reason}</bdi>
                          <bdi className="text-muted-foreground text-xs">
                            {joinFacts([line.by ?? copy.someone, momentText(line.at, locale)], locale)}
                          </bdi>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </PageSection>
      {data.mayChooseManager ? (
        <ManagerChoice
          key={data.managerId ?? "automatic"}
          data={data}
          locale={locale}
          onSaved={() => {
            setMessage({ kind: "ok", text: copy.managerSaved });
            router.refresh();
          }}
        />
      ) : null}
      {changing ? (
        <DaysDialog
          data={data}
          kind={changing.kind}
          locale={locale}
          typeId={changing.typeId}
          onClose={() => setChanging(null)}
          onSaved={(next) => {
            setData(next);
            setChanging(null);
            setMessage({ kind: "ok", text: copy.daysSaved });
          }}
        />
      ) : null}
      {asking ? (
        <AskDialog
          colleagues={data.choices}
          earliest={null}
          forName={personName(person, locale)}
          locale={locale}
          personId={person.id}
          years={[{ year: data.year, types: data.types }]}
          onClose={() => setAsking(false)}
          onSent={(_, paperMissing) => {
            setAsking(false);
            setMessage(paperMissing ? { kind: "error", text: copy.sentNoPaper } : { kind: "ok", text: copy.sentFor });
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

/** Who answers this person's requests. Without a choice it is the Site Manager, or a director. */
function ManagerChoice({
  data,
  locale,
  onSaved,
}: {
  readonly data: LeavePerson;
  readonly locale: DashboardLocale;
  readonly onSaved: () => void;
}) {
  const copy = companyLeaveCopy[locale];
  const [managerId, setManagerId] = useState(data.managerId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    setError(null);
    const result = await sendPeople<LeavePerson>(`${LEAVE_API}/people/${data.person.id}/manager`, "PUT", {
      managerId: managerId || null,
    });
    setPending(false);
    if (result.ok) return onSaved();
    setError(leaveError(copy, result.status, result.code));
  }

  return (
    <PageSection title={copy.manager}>
      <div className="grid max-w-md gap-4">
        <p className="text-sm">
          <bdi>
            {data.managers.length > 0
              ? fill(copy.managerNow, { who: joinFacts(data.managers, locale) })
              : copy.managerNobody}
          </bdi>
        </p>
        <FormField hint={copy.managerHint} label={copy.manager}>
          <select className={fieldClass} value={managerId} onChange={(event) => setManagerId(event.target.value)}>
            <option value="">{copy.managerDefault}</option>
            {data.choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {joinFacts([personName(choice, locale), personJob(choice, locale)].filter(Boolean), locale)}
              </option>
            ))}
          </select>
        </FormField>
        <MessageLine message={error ? { kind: "error", text: error } : null} />
        <Button
          type="button"
          className={`${tapClass} w-fit`}
          disabled={pending || managerId === (data.managerId ?? "")}
          onClick={save}
        >
          {pending ? copy.saving : copy.save}
        </Button>
      </div>
    </PageSection>
  );
}

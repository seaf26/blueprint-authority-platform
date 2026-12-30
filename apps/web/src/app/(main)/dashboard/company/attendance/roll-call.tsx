"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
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
import {
  type AttendanceDay,
  type AttendancePerson,
  clockText,
  dayUrl,
  keptMarks,
  saveRollCall,
} from "@/lib/company/attendance";
import {
  clockInEgypt,
  isComplete,
  leavesNextDay,
  type MarkDraft,
  type MarkEntry,
  type MarkStatus,
  rollCallEntries,
  sameMark,
} from "@/lib/company/attendance-marks.mjs";
import { countText, dayText, momentText, personJob, personName, sendPeople } from "@/lib/company/people";
import {
  amountText,
  attendanceError,
  companyAttendanceCopy,
  fill,
  joinFacts,
} from "@/lib/i18n/company-attendance-copy";
import { companyPeopleCopy } from "@/lib/i18n/company-people-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { OUTBOX_UPDATED, sendOutboxNow } from "@/lib/offline/client";

import { fieldClass, type Message, MessageLine, tapClass } from "../people/form-parts";
import { CorrectDialog } from "./correct-dialog";
import { MARK_STATUSES, MarkBadge, MarkStory, MarkTimes } from "./mark-parts";

type Drafts = Record<string, MarkDraft>;
/** With more people than this, a search box is worth its place. */
const SEARCH_FROM = 12;

export function RollCall({
  initial,
  canManage,
  locale,
  onDirty,
  onChanged,
}: {
  readonly initial: AttendanceDay;
  readonly canManage: boolean;
  readonly locale: DashboardLocale;
  readonly onDirty: (dirty: boolean) => void;
  readonly onChanged: () => void;
}) {
  const copy = companyAttendanceCopy[locale];
  const [data, setData] = useState(initial);
  const latest = useRef(initial);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [kept, setKept] = useState<MarkEntry[]>([]);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  const [closing, setClosing] = useState(false);
  const [correcting, setCorrecting] = useState<AttendancePerson | null>(null);
  const [pastTime, setPastTime] = useState("08:00");
  const [search, setSearch] = useState("");
  const base = dayUrl(data.place.id, data.day);
  const isToday = data.day === data.today;
  const changed = Object.keys(drafts).length;

  useEffect(() => {
    onDirty(changed > 0);
    if (changed === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, onDirty]);

  /** The latest from the server. A draft about someone whose mark has moved on is dropped, never put over it. */
  const show = useCallback((next: AttendanceDay) => {
    const versions = new Map(latest.current.people.map((person) => [person.id, person.mark?.recordVersion ?? 0]));
    const same = new Set(
      next.people
        .filter((person) => versions.get(person.id) === (person.mark?.recordVersion ?? 0))
        .map((person) => person.id),
    );
    latest.current = next;
    setData(next);
    setDrafts((current) =>
      next.canMark ? Object.fromEntries(Object.entries(current).filter(([id]) => same.has(id))) : {},
    );
  }, []);
  // The page was read again (an import, a press, a closed day): the list follows.
  useEffect(() => show(initial), [initial, show]);

  const reload = useCallback(async () => {
    try {
      const response = await fetch(base, { credentials: "same-origin", cache: "no-store" });
      const answer = response.ok ? ((await response.json()) as { data?: AttendanceDay }) : null;
      if (answer?.data) show(answer.data);
    } catch {
      // No signal: what is on screen stays.
    }
  }, [base, show]);

  useEffect(() => {
    let had = 0;
    const refresh = async () => {
      const { entries } = await keptMarks(`${base}/marks`);
      setKept(entries);
      // What waited has gone: it was sent, or refused. Either way the server knows better now.
      if (had > 0 && entries.length === 0) {
        setMessage(null);
        void reload();
        onChanged();
      }
      had = entries.length;
    };
    const onUpdate = () => void refresh();
    void refresh();
    window.addEventListener(OUTBOX_UPDATED, onUpdate);
    return () => window.removeEventListener(OUTBOX_UPDATED, onUpdate);
  }, [base, reload, onChanged]);

  const keptById = useMemo(() => new Map(kept.map((entry) => [entry.personId, entry])), [kept]);
  const savedMark = (person: AttendancePerson): MarkDraft | null => keptById.get(person.id) ?? person.mark;
  const markOf = (person: AttendancePerson): MarkDraft | null => drafts[person.id] ?? savedMark(person);

  function draft(next: Drafts) {
    setMessage(null);
    setDrafts((current) => {
      const all = { ...current, ...next };
      for (const person of data.people) if (sameMark(all[person.id], savedMark(person))) delete all[person.id];
      return all;
    });
  }

  function markFor(status: MarkStatus, before: MarkDraft | null): MarkDraft {
    if (status !== "present") return { status, cameAt: null, leftAt: null };
    const time = isToday ? clockInEgypt(new Date()) : pastTime || null;
    return { status, cameAt: before?.cameAt ?? time, leftAt: before?.leftAt ?? null };
  }

  const count = (status: MarkStatus | null) =>
    data.people.filter((person) => (markOf(person)?.status ?? null) === status).length;
  // Approved leave needs no mark: closing the day writes it (spec 377).
  const isAway = (person: AttendancePerson) => person.onLeave && !markOf(person);
  const unmarked = data.people.filter((person) => !markOf(person) && !person.onLeave);
  const onLeave = count("leave") + data.people.filter(isAway).length;
  const stillHere = data.people.filter((person) => {
    const mark = markOf(person);
    return mark?.status === "present" && Boolean(mark.cameAt) && !mark.leftAt;
  });
  const numbers = (value: number) => countText(value, locale);

  async function save() {
    if (Object.values(drafts).some((mark) => !isComplete(mark))) {
      return setMessage({ kind: "error", text: copy.fillTime });
    }
    setPending(true);
    setMessage(null);
    const result = await saveRollCall(
      data.place.id,
      data.day,
      rollCallEntries(data.people, drafts),
      dayText(data.day, locale),
    );
    setPending(false);
    if (result.ok === "kept") {
      setDrafts({});
      return setMessage({ kind: "ok", text: copy.kept });
    }
    if (result.ok) {
      setDrafts({});
      show(result.data);
      setMessage({ kind: "ok", text: copy.saved });
      return onChanged();
    }
    setMessage({ kind: "error", text: attendanceError(copy, result.status, result.code) });
    if (result.status === 409) {
      await reload();
      // Marks the phone still holds may be the ones refused: let them settle into the list of things to look at.
      if (kept.length > 0) void sendOutboxNow();
    }
  }

  async function close() {
    setClosing(false);
    setPending(true);
    setMessage(null);
    const result = await sendPeople<AttendanceDay>(`${base}/close`, "POST", { recordVersion: data.recordVersion });
    setPending(false);
    if (result.ok) {
      show(result.data);
      setMessage({ kind: "ok", text: copy.dayClosed });
      return onChanged();
    }
    setMessage({ kind: "error", text: attendanceError(copy, result.status, result.code) });
    if (result.status === 409) await reload();
  }

  const wanted = search.trim().toLowerCase();
  const shown = wanted
    ? data.people.filter((person) =>
        [person.nameAr, person.nameEn, person.jobAr, person.jobEn].some((text) => text?.toLowerCase().includes(wanted)),
      )
    : data.people;

  return (
    <PageSection
      title={dayText(data.day, locale)}
      action={data.state === "closed" ? <StatusBadge status="approved">{copy.closed}</StatusBadge> : null}
    >
      <div className="grid gap-4">
        {data.state === "closed" && data.people.length === 0 ? (
          <p className="text-sm">{copy.closedForYou}</p>
        ) : data.people.length === 0 ? (
          <div className="grid gap-1 text-sm">
            <p>{copy.nobody}</p>
            <p className="text-muted-foreground">{copy.nobodyHint}</p>
          </div>
        ) : (
          <p className="text-sm tabular-nums" role="status">
            {joinFacts(
              [
                fill(copy.presentCount, { count: numbers(count("present")), total: numbers(data.people.length) }),
                ...(count("absent") ? [fill(copy.absentCount, { count: numbers(count("absent")) })] : []),
                ...(onLeave ? [fill(copy.leaveCount, { count: numbers(onLeave) })] : []),
                ...(unmarked.length ? [fill(copy.leftCount, { count: numbers(unmarked.length) })] : []),
              ],
              locale,
            )}
          </p>
        )}
        {data.closedAt ? (
          <p className="text-muted-foreground text-xs">
            <bdi>
              {fill(copy.closedBy, { who: data.closedBy ?? copy.someone, when: momentText(data.closedAt, locale) })}
            </bdi>
          </p>
        ) : null}

        {data.canMark && data.people.length > 0 ? (
          <div className="flex flex-wrap items-end gap-2">
            {isToday ? null : (
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{copy.timeToUse}</span>
                <input
                  className={fieldClass}
                  type="time"
                  value={pastTime}
                  onChange={(event) => setPastTime(event.target.value)}
                />
                <span className="text-muted-foreground text-xs">{copy.timeToUseHint}</span>
              </label>
            )}
            {unmarked.length > 0 ? (
              <Button
                type="button"
                className={tapClass}
                variant="outline"
                onClick={() =>
                  draft(Object.fromEntries(unmarked.map((person) => [person.id, markFor("present", null)])))
                }
              >
                {copy.restPresent}
              </Button>
            ) : null}
            {isToday && stillHere.length > 0 ? (
              <Button
                type="button"
                className={tapClass}
                variant="outline"
                onClick={() => {
                  const now = clockInEgypt(new Date());
                  draft(
                    Object.fromEntries(
                      stillHere.flatMap((person) => {
                        const mark = markOf(person);
                        // Marked present this very minute: a time out equal to the time in would be refused.
                        return mark && mark.cameAt !== now ? [[person.id, { ...mark, leftAt: now }]] : [];
                      }),
                    ),
                  );
                }}
              >
                {copy.allLeave}
              </Button>
            ) : null}
          </div>
        ) : null}

        {data.people.length > SEARCH_FROM ? (
          <input
            aria-label={companyPeopleCopy[locale].search}
            className={fieldClass}
            placeholder={companyPeopleCopy[locale].search}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        ) : null}
        {wanted && shown.length === 0 ? <p className="text-sm">{companyPeopleCopy[locale].noMatch}</p> : null}

        <ul className="grid gap-3 md:grid-cols-2 empty:hidden">
          {shown.map((person) => {
            const mark = markOf(person);
            const name = personName(person, locale);
            const waiting = !drafts[person.id] && keptById.has(person.id);
            return (
              <li key={person.id} className="grid content-start gap-3 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    {canManage ? (
                      <Link
                        className="text-sm font-semibold break-words underline-offset-4 hover:underline"
                        href={`/dashboard/company/attendance/${person.id}?month=${data.day.slice(0, 7)}`}
                        prefetch={false}
                      >
                        <bdi>{name}</bdi>
                      </Link>
                    ) : (
                      <p className="text-sm font-semibold break-words">
                        <bdi>{name}</bdi>
                      </p>
                    )}
                    <p className="text-muted-foreground text-xs">
                      <bdi>{personJob(person, locale)}</bdi>
                    </p>
                  </div>
                  {data.canMark && !isAway(person) ? null : (
                    <MarkBadge locale={locale} status={mark?.status ?? (person.onLeave ? "leave" : null)} />
                  )}
                </div>
                {person.safetyEnded ? (
                  <div className="grid gap-1">
                    <StatusBadge status="at-risk">{copy.safetyEnded}</StatusBadge>
                    {data.canMark ? <p className="text-muted-foreground text-xs">{copy.safetyEndedHint}</p> : null}
                  </div>
                ) : null}
                {data.canMark && isAway(person) ? (
                  <p className="text-muted-foreground text-xs">{copy.approvedLeave}</p>
                ) : null}
                {data.canMark
                  ? person.overtime.map(({ from, to }) => (
                      <p key={from} className="text-info text-xs">
                        {fill(copy.agreedOvertime, { from: clockText(from, locale), to: clockText(to, locale) })}
                      </p>
                    ))
                  : null}
                {data.canMark ? (
                  <>
                    {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a grid of equal buttons here. */}
                    <div aria-label={name} className="grid grid-cols-3 gap-1" role="group">
                      {MARK_STATUSES.map((status) => (
                        <Button
                          key={status}
                          type="button"
                          aria-pressed={mark?.status === status}
                          className="min-h-11 px-1"
                          disabled={pending}
                          variant={mark?.status === status ? "default" : "outline"}
                          onClick={() => mark?.status !== status && draft({ [person.id]: markFor(status, mark) })}
                        >
                          {copy[status]}
                        </Button>
                      ))}
                    </div>
                    {mark?.status === "present" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="grid min-w-0 gap-1 text-xs">
                          <span>{copy.cameAt}</span>
                          <input
                            className={fieldClass}
                            type="time"
                            value={mark.cameAt ?? ""}
                            onChange={(event) =>
                              draft({ [person.id]: { ...pick(mark), cameAt: event.target.value || null } })
                            }
                          />
                        </label>
                        <label className="grid min-w-0 gap-1 text-xs">
                          <span>
                            {copy.leftAt}
                            {leavesNextDay(mark) ? ` (${copy.nextDayNote})` : null}
                          </span>
                          <input
                            className={fieldClass}
                            type="time"
                            value={mark.leftAt ?? ""}
                            onChange={(event) =>
                              draft({ [person.id]: { ...pick(mark), leftAt: event.target.value || null } })
                            }
                          />
                        </label>
                      </div>
                    ) : null}
                  </>
                ) : mark ? (
                  <MarkTimes locale={locale} mark={mark} />
                ) : null}
                {waiting ? (
                  <StatusBadge status="pending">{copy.waitingSignal}</StatusBadge>
                ) : person.mark && !drafts[person.id] ? (
                  <MarkStory locale={locale} mark={person.mark} />
                ) : null}
                {data.canCorrect ? (
                  <Button
                    type="button"
                    className={`${tapClass} w-fit`}
                    variant="outline"
                    onClick={() => setCorrecting(person)}
                  >
                    {copy.correct}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>

        <MessageLine message={message} />
        {data.canMark && data.people.length > 0 ? (
          <div
            className={
              changed > 0
                ? "bg-card sticky bottom-0 z-10 -mx-2 flex flex-wrap items-center gap-2 border-t px-2 py-3"
                : ""
            }
          >
            {changed > 0 ? (
              <>
                <span className="text-sm" role="status">
                  {amountText(copy.unsaved, changed, locale)}
                </span>
                <Button type="button" className={tapClass} disabled={pending} onClick={save}>
                  {pending ? copy.saving : copy.save}
                </Button>
                <Button
                  type="button"
                  className={tapClass}
                  disabled={pending}
                  variant="outline"
                  onClick={() => {
                    setDrafts({});
                    setMessage(null);
                  }}
                >
                  {copy.cancel}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
        {data.state === "open" && data.people.length > 0 && (data.canMark || unmarked.length === 0) ? (
          data.canClose ? (
            <div className="grid gap-2 border-t pt-4">
              <Button
                type="button"
                className={`${tapClass} w-fit`}
                disabled={pending || changed > 0 || kept.length > 0 || unmarked.length > 0}
                onClick={() => setClosing(true)}
              >
                {copy.close}
              </Button>
              {unmarked.length > 0 ? (
                <p className="text-muted-foreground text-sm">{amountText(copy.markFirst, unmarked.length, locale)}</p>
              ) : changed > 0 ? (
                <p className="text-muted-foreground text-sm">{copy.saveFirst}</p>
              ) : kept.length > 0 ? (
                <p className="text-muted-foreground text-sm">{copy.waitingSignal}</p>
              ) : null}
            </div>
          ) : (
            <p className="text-muted-foreground border-t pt-4 text-sm">{copy.managerCloses}</p>
          )
        ) : null}
      </div>

      <AlertDialog open={closing} onOpenChange={setClosing}>
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.confirmClose}</AlertDialogTitle>
            <AlertDialogDescription>
              {stillHere.length > 0 ? `${amountText(copy.confirmNoLeaving, stillHere.length, locale)} ` : null}
              {copy.confirmCloseText}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={tapClass}>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction className={tapClass} onClick={close}>
              {copy.close}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {correcting ? (
        <CorrectDialog
          data={data}
          locale={locale}
          person={correcting}
          onClose={() => setCorrecting(null)}
          onSaved={(next) => {
            setCorrecting(null);
            show(next);
            setMessage({ kind: "ok", text: copy.corrected });
          }}
          onStale={(text) => {
            setCorrecting(null);
            setMessage({ kind: "error", text });
            void reload();
          }}
        />
      ) : null}
    </PageSection>
  );
}

const pick = ({ status, cameAt, leftAt }: MarkDraft): MarkDraft => ({ status, cameAt, leftAt });

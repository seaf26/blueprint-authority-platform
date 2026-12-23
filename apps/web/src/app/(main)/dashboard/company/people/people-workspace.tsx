"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ChevronRight, Plus } from "lucide-react";

import { Fold } from "@/components/app/fold";
import { StatStrip } from "@/components/app/stat-strip";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  countText,
  type PeopleData,
  type PersonLine,
  personJob,
  personName,
  type SendResult,
  sendPeople,
} from "@/lib/company/people";
import { companyPeopleCopy, peopleError } from "@/lib/i18n/company-people-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { fieldClass, type Message, MessageLine, tapClass } from "./form-parts";
import { PersonForm } from "./person-form";

type Show = "all" | "attention" | "left";

const needsAttention = (person: PersonLine) =>
  !person.hasLeft && (person.endedPapers ?? 0) + (person.endingPapers ?? 0) + (person.openCorrections ?? 0) > 0;

export function PeopleWorkspace({
  locale,
  initial,
}: {
  readonly locale: DashboardLocale;
  readonly initial: PeopleData;
}) {
  const copy = companyPeopleCopy[locale];
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");

  async function reload() {
    const response = await fetch("/api/company/people", { credentials: "same-origin", cache: "no-store" }).catch(
      () => null,
    );
    const body = (await response?.json().catch(() => null)) as { data?: PeopleData } | null;
    if (response?.ok && body?.data) setData(body.data);
  }

  async function switchHr(enabled: boolean) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result: SendResult<PeopleData> = await sendPeople("/api/company/people/settings", "PUT", {
      enabled,
      recordVersion: data.settingsVersion,
    });
    setPending(false);
    if (!result.ok) {
      if (result.status === 409) await reload();
      return setMessage({ kind: "error", text: peopleError(copy, result.status, result.code) });
    }
    setData(result.data);
    setMessage({ kind: "ok", text: enabled ? copy.switchedOn : copy.switchedOff });
    router.refresh();
  }

  if (!data.enabled) {
    return (
      <div className="grid gap-4">
        <MessageLine message={message} />
        <Card>
          <CardHeader>
            <CardTitle>{copy.offTitle}</CardTitle>
            <CardDescription>{data.canSwitch ? copy.offAdmin : copy.offOther}</CardDescription>
          </CardHeader>
          {data.canSwitch ? (
            <CardContent className="grid gap-4">
              <p className="text-sm">{copy.offPrivacy}</p>
              <div>
                <Button type="button" className={tapClass} disabled={pending} onClick={() => void switchHr(true)}>
                  {copy.switchOn}
                </Button>
              </div>
            </CardContent>
          ) : null}
        </Card>
      </div>
    );
  }

  const working = data.people.filter((person) => !person.hasLeft);
  const total = (key: "endedPapers" | "endingPapers" | "openCorrections") =>
    working.reduce((sum, person) => sum + (person[key] ?? 0), 0);
  const [ended, ending, asks] = [total("endedPapers"), total("endingPapers"), total("openCorrections")];
  const inShow: Record<Show, PersonLine[]> = {
    all: working,
    attention: working.filter(needsAttention),
    left: data.people.filter((person) => person.hasLeft),
  };
  const wanted = search.trim().toLocaleLowerCase();
  const listed = (data.canManage ? inShow[show] : data.people).filter(
    (person) =>
      wanted === "" ||
      [person.nameEn, person.nameAr, person.jobEn, person.jobAr, person.projectLabel].some((text) =>
        text?.toLocaleLowerCase().includes(wanted),
      ),
  );
  const shows: { id: Show; label: string }[] = [
    { id: "all", label: copy.showAll },
    { id: "attention", label: copy.showAttention },
    { id: "left", label: copy.showLeft },
  ];

  // Only what needs HR now: a tile with nothing in it would be an empty box.
  const [tile1, tile2, tile3] = (
    [
      { id: "ended", label: copy.tileEnded, count: ended, note: copy.tileEndedNote, tone: "alert" },
      { id: "ending", label: copy.tileEnding, count: ending, note: copy.tileEndingNote, tone: "info" },
      { id: "corrections", label: copy.tileCorrections, count: asks, note: copy.tileCorrectionsNote, tone: "info" },
    ] as const
  )
    .filter((tile) => data.canManage && tile.count > 0)
    .map(({ count, ...tile }) => ({ ...tile, value: countText(count, locale) }));

  return (
    <div className="grid gap-6">
      <MessageLine message={message} />

      {data.myPersonId ? (
        <Link
          className="hover:bg-muted/50 focus-visible:outline-ring bg-card flex min-h-14 items-center justify-between gap-3 rounded-lg border px-5 py-3 focus-visible:outline-2"
          href={`/dashboard/company/people/${data.myPersonId}`}
          prefetch={false}
        >
          <span>
            <span className="block font-semibold">{copy.myRecord}</span>
            <span className="text-muted-foreground block text-sm">{copy.myRecordHint}</span>
          </span>
          <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0 rtl:rotate-180" />
        </Link>
      ) : null}

      {tile1 ? (
        <StatStrip label={copy.summary} tiles={tile2 ? (tile3 ? [tile1, tile2, tile3] : [tile1, tile2]) : [tile1]} />
      ) : null}

      <section aria-label={copy.title} className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {data.people.length > 0 ? (
            <input
              aria-label={copy.search}
              className={`${fieldClass} flex-1 basis-60`}
              placeholder={copy.search}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : null}
          {data.canManage ? (
            <Button type="button" className={tapClass} onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              {copy.addPerson}
            </Button>
          ) : null}
        </div>
        {data.canManage && data.people.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {shows.map(({ id, label }) => (
              <Button
                key={id}
                type="button"
                aria-pressed={show === id}
                className={tapClass}
                variant={show === id ? "secondary" : "outline"}
                onClick={() => setShow(id)}
              >
                {label} <span className="text-muted-foreground">{countText(inShow[id].length, locale)}</span>
              </Button>
            ))}
          </div>
        ) : null}

        {/* Just switched on: the administrator's next step is to name the HR Officer. */}
        {data.people.length === 0 && data.canSwitch && !data.canManage ? (
          <RoleHint locale={locale} />
        ) : listed.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {data.people.length > 0 ? copy.noMatch : data.canManage ? copy.nobodyHr : copy.nobody}
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {listed.map((person) => (
              <li key={person.id}>
                {data.canManage ? (
                  <Link
                    className="hover:bg-muted/50 focus-visible:outline-ring bg-card block h-full rounded-lg border px-4 py-3 focus-visible:outline-2"
                    href={`/dashboard/company/people/${person.id}`}
                    prefetch={false}
                  >
                    <PersonCard locale={locale} person={person} forHr />
                  </Link>
                ) : (
                  <div className="bg-card h-full rounded-lg border px-4 py-3">
                    <PersonCard locale={locale} person={person} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.canSwitch ? (
        <Fold title={copy.settings}>
          <RoleHint locale={locale} />
          <p className="text-muted-foreground text-sm">{copy.offKeeps}</p>
          <div>
            <Button
              type="button"
              variant="outline"
              className={tapClass}
              disabled={pending}
              onClick={() => setConfirmOff(true)}
            >
              {copy.switchOff}
            </Button>
          </div>
        </Fold>
      ) : null}

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.confirmOffTitle}</AlertDialogTitle>
            <AlertDialogDescription>{copy.offKeeps}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void switchHr(false)}>{copy.switchOff}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {adding ? (
        <PersonForm
          accounts={data.accounts}
          locale={locale}
          projects={data.projects}
          onClose={() => setAdding(false)}
          onConflict={() => setAdding(false)}
          // The new record opens at once: the next thing HR does is add the papers.
          onSaved={(record) => router.push(`/dashboard/company/people/${record.person.id}`)}
        />
      ) : null}
    </div>
  );
}

function RoleHint({ locale }: { readonly locale: DashboardLocale }) {
  const copy = companyPeopleCopy[locale];
  return (
    <p className="text-sm">
      {copy.hrOfficerHint}{" "}
      <Link className="font-medium underline underline-offset-4" href="/dashboard/access" prefetch={false}>
        {copy.openRoleAccess}
      </Link>
    </p>
  );
}

function PersonCard({
  locale,
  person,
  forHr = false,
}: {
  readonly locale: DashboardLocale;
  readonly person: PersonLine;
  readonly forHr?: boolean;
}) {
  const copy = companyPeopleCopy[locale];
  const count = (words: { one: string; many: string }, value: number) =>
    value === 1 ? words.one : words.many.replace("{count}", countText(value, locale));
  return (
    <div className="grid gap-2">
      <div className="min-w-0">
        <p className="font-semibold break-words">
          <bdi>{personName(person, locale)}</bdi>
        </p>
        <p className="text-muted-foreground text-sm break-words">
          <bdi>{personJob(person, locale)}</bdi>
        </p>
      </div>
      {forHr ? (
        <>
          <p className="text-muted-foreground text-xs">
            <bdi>{person.projectLabel ?? copy.noProject}</bdi>
            {person.hasSignIn ? null : ` · ${copy.noSignIn}`}
          </p>
          <div className="flex flex-wrap gap-1.5 empty:hidden">
            {person.hasLeft ? <StatusBadge status="pending">{copy.left}</StatusBadge> : null}
            {!person.hasLeft && person.endedPapers ? (
              <StatusBadge status="overdue">{count(copy.ended, person.endedPapers)}</StatusBadge>
            ) : null}
            {!person.hasLeft && person.endingPapers ? (
              <StatusBadge status="at-risk">{count(copy.ending, person.endingPapers)}</StatusBadge>
            ) : null}
            {person.openCorrections ? (
              <StatusBadge status="in-review">{count(copy.asks, person.openCorrections)}</StatusBadge>
            ) : null}
          </div>
        </>
      ) : null}
      {person.safetyEnded ? (
        <div className="grid gap-1">
          <StatusBadge status="at-risk">{copy.safetyEnded}</StatusBadge>
          <p className="text-muted-foreground text-xs">{copy.safetyEndedHint}</p>
        </div>
      ) : null}
    </div>
  );
}

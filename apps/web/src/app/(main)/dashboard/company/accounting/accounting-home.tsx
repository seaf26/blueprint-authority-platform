"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { day, egp, minorFrom, type Overview, type Place } from "@/lib/company/accounting";
import { accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { minorToInput } from "@/lib/i18n/money.mjs";

import {
  AccountantChecks,
  Check,
  DateInput,
  Field,
  FormButtons,
  Money,
  MoneyInput,
  NoteLine,
  TextInput,
  tall,
  useAccountingSend,
} from "./accounting-parts";

function StartForm({ locale, today }: { locale: DashboardLocale; today: string }) {
  const { copy, busy, note, send } = useAccountingSend(locale);
  const [startDate, setStartDate] = useState(`${today.slice(0, 8)}01`);
  return (
    <PageSection title={copy.overview.start}>
      <form
        className="flex max-w-xl flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send("/start", "POST", { startDate });
        }}
      >
        <Field label={copy.overview.startDate} help={copy.overview.startHelp}>
          <DateInput value={startDate} max={today} onChange={setStartDate} />
        </Field>
        <AccountantChecks locale={locale} />
        <NoteLine note={note} />
        <div>
          <Button type="submit" className={tall} disabled={busy}>
            {busy ? copy.saving : copy.overview.startButton}
          </Button>
        </div>
      </form>
    </PageSection>
  );
}

function Limit({ locale, data }: { locale: DashboardLocale; data: Overview }) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const limit = data.settings?.directorLimitMinor ?? null;
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(limit === null ? "" : minorToInput(limit, "EGP"));

  async function submit() {
    const directorLimitMinor = value.trim() === "" ? null : minorFrom(value);
    if (value.trim() !== "" && !directorLimitMinor) return setNote({ tone: "bad", text: copy.checkAmount });
    const sent = await send("/limit", "PUT", { directorLimitMinor, recordVersion: data.settings?.recordVersion ?? 0 });
    if (sent.status === "saved") setOpen(false);
  }

  return (
    <PageSection title={copy.overview.limit}>
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          {limit === null
            ? copy.overview.limitNone
            : put(copy.overview.limitSet, { amount: `${egp(limit, locale)} ${copy.amountUnit}` })}
        </p>
        {open ? (
          <form
            className="flex max-w-sm flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Field label={copy.overview.limitField} help={copy.overview.limitHelp}>
              <MoneyInput copy={copy} value={value} onChange={setValue} />
            </Field>
            <FormButtons copy={copy} busy={busy} onCancel={() => setOpen(false)} />
          </form>
        ) : data.can.direct ? (
          <div>
            <Button variant="outline" className={tall} onClick={() => setOpen(true)}>
              {copy.change}
            </Button>
          </div>
        ) : null}
        <NoteLine note={note} />
      </div>
    </PageSection>
  );
}

function OutsideForm({
  locale,
  project,
  onDone,
}: {
  locale: DashboardLocale;
  project: Place | null;
  onDone: () => void;
}) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const [name, setName] = useState(project?.label ?? "");
  const [client, setClient] = useState(project?.client ?? "");
  const [value, setValue] = useState(
    project?.contractValueMinor ? minorToInput(project.contractValueMinor, "EGP") : "",
  );
  const [active, setActive] = useState(project?.active ?? true);

  async function submit() {
    const contractValueMinor = value.trim() === "" ? null : minorFrom(value);
    if (value.trim() !== "" && !contractValueMinor) return setNote({ tone: "bad", text: copy.checkAmount });
    const sent = await send(
      project ? `/outside-projects/${project.id}` : "/outside-projects",
      project ? "PUT" : "POST",
      {
        name: name.trim(),
        clientName: client.trim(),
        contractValueMinor,
        active,
        recordVersion: project?.recordVersion ?? 0,
      },
    );
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={copy.overview.name}>
          <TextInput value={name} max={160} required onChange={setName} />
        </Field>
        <Field label={copy.overview.client}>
          <TextInput value={client} max={160} required onChange={setClient} />
        </Field>
        <Field label={copy.overview.value} help={copy.optional}>
          <MoneyInput copy={copy} value={value} onChange={setValue} />
        </Field>
      </div>
      {project ? <Check label={copy.overview.active} checked={active} onChange={setActive} /> : null}
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

function OutsideProjects({ locale, projects }: { locale: DashboardLocale; projects: Place[] }) {
  const copy = accountingCopy[locale];
  // "new", a project's id, or nothing open.
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <PageSection title={copy.overview.outside}>
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground text-sm">{copy.overview.outsideHelp}</p>
        {projects.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {projects.map((project) => (
              <li key={project.id} className="p-4">
                {editing === project.id ? (
                  <OutsideForm locale={locale} project={project} onDone={() => setEditing(null)} />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium" dir="auto">
                        {project.label}
                      </p>
                      <p className="text-muted-foreground">
                        <bdi>{project.client}</bdi>
                        {project.contractValueMinor ? (
                          <>
                            {" · "}
                            <Money minor={project.contractValueMinor} locale={locale} />
                          </>
                        ) : null}
                        {project.active ? "" : ` · ${copy.overview.closed}`}
                      </p>
                    </div>
                    <Button variant="outline" className={tall} onClick={() => setEditing(project.id)}>
                      {copy.change}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {editing === "new" ? (
          <OutsideForm locale={locale} project={null} onDone={() => setEditing(null)} />
        ) : (
          <div>
            <Button variant="outline" className={tall} onClick={() => setEditing("new")}>
              {copy.overview.addOutside}
            </Button>
          </div>
        )}
      </div>
    </PageSection>
  );
}

/** What waits for this person first; the settings of the books under it. */
export function AccountingHome({ locale, data }: { locale: DashboardLocale; data: Overview }) {
  const copy = accountingCopy[locale];
  if (!data.started) {
    return data.canStart ? (
      <StartForm locale={locale} today={data.today} />
    ) : (
      <EmptyState
        title={copy.notStarted}
        description={copy.notStartedHelp}
        action={
          <Button asChild variant="outline" className={tall}>
            <Link href="/dashboard/company/members" prefetch={false}>
              {copy.giveRole}
            </Link>
          </Button>
        }
      />
    );
  }
  return (
    <>
      <PageSection title={copy.overview.waiting}>
        {data.waiting.length === 0 ? (
          <p className="text-muted-foreground text-sm">{copy.overview.nothing}</p>
        ) : (
          <ul className="divide-y">
            {data.waiting.map((one) => (
              <li key={one.code}>
                <Link
                  className="hover:bg-muted/50 flex min-h-12 items-center justify-between gap-3 py-2 text-sm font-medium"
                  href={one.path}
                  prefetch={false}
                >
                  {copy.overview.waitingLines[one.code] ?? one.code}
                  {one.code === "approve-list" ? null : (
                    <StatusBadge status="in-review" locale={locale}>
                      {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(one.count)}
                    </StatusBadge>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageSection>
      {data.settings ? <Limit locale={locale} data={data} /> : null}
      {data.can.keep ? <OutsideProjects locale={locale} projects={data.outsideProjects} /> : null}
      {data.settings ? (
        <p className="text-muted-foreground text-sm">
          {copy.overview.startDate}: {day(data.settings.startDate, locale)}
        </p>
      ) : null}
    </>
  );
}

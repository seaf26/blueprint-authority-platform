"use client";

import { useState } from "react";

import Link from "next/link";

import { CalendarClock, FileText, Pencil, Plus, RefreshCw, Share2, TriangleAlert } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  byUrgency,
  dayText,
  type EquipmentCopy,
  type EquipmentList,
  endingSoon,
  equipmentCopy,
  fillText,
  type Machine,
  type MachineStatus,
  type Paper,
  paperName,
  paperTimeLeft,
  sendEquipment,
} from "@/lib/company/equipment";
import { type Breakdown, durationText, type ServiceMachine } from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

import { MachineForm, PaperForm } from "./equipment-forms";
import { EquipmentTabs } from "./equipment-tabs";

type Filter = "all" | "blocked" | "soon" | "off";
type Editing =
  | { kind: "machine"; machine: Machine | null }
  | { kind: "paper"; machine: Machine; paper: Paper | null; renew: boolean };

const STATUS_BADGE: Record<MachineStatus, StatusKey> = { working: "approved", stopped: "at-risk", free: "pending" };

const inFilter: Record<Filter, (machine: Machine) => boolean> = {
  all: (machine) => machine.onList,
  blocked: (machine) => machine.onList && machine.blocked,
  soon: (machine) => machine.onList && endingSoon(machine),
  off: (machine) => !machine.onList,
};

export function EquipmentWorkspace({
  locale,
  initial,
  breakdowns,
  services,
}: {
  locale: DashboardLocale;
  initial: EquipmentList;
  breakdowns: readonly Breakdown[];
  services: readonly ServiceMachine[];
}) {
  const copy = equipmentCopy[locale];
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const [machines, setMachines] = useState(initial.machines);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busyPaper, setBusyPaper] = useState("");
  const [problem, setProblem] = useState<{ paperId: string; text: string } | null>(null);

  const keep = (saved: Machine) =>
    setMachines((current) =>
      current.some(({ id }) => id === saved.id)
        ? current.map((machine) => (machine.id === saved.id ? saved : machine))
        : [...current, saved],
    );
  const share = async (paper: Paper, shared: boolean) => {
    setBusyPaper(paper.id);
    setProblem(null);
    const result = await sendEquipment(
      `/api/company/equipment-papers/${paper.id}/share`,
      "POST",
      { recordVersion: paper.recordVersion, shared },
      copy,
    );
    if (result.ok) keep(result.machine);
    else setProblem({ paperId: paper.id, text: result.error });
    setBusyPaper("");
  };

  const wanted = search.trim().toLocaleLowerCase();
  const shown = machines
    .filter(inFilter[filter])
    .filter(({ name, code }) => `${name} ${code}`.toLocaleLowerCase().includes(wanted))
    .sort(byUrgency);
  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: copy.all },
    { id: "blocked", label: copy.blockedFilter },
    { id: "soon", label: copy.soonFilter },
    { id: "off", label: copy.offFilter },
  ];
  const addMachine = (
    <Button onClick={() => setEditing({ kind: "machine", machine: null })}>
      <Plus aria-hidden />
      {copy.addMachine}
    </Button>
  );

  return (
    <>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={copy.intro}
        actions={initial.canEdit && machines.length > 0 ? addMachine : undefined}
      />

      <EquipmentTabs locale={locale} here="machines" seesHours={initial.seesHours} />

      <div className="text-muted-foreground space-y-1 text-sm">
        <p>
          {initial.managers.length > 0
            ? fillText(copy.kept, { names: initial.managers.join(locale === "ar" ? "، " : ", ") })
            : copy.keptByDirector}{" "}
          {initial.managers.length === 0 && initial.canGiveRole ? (
            <Link className="text-foreground underline underline-offset-4" href="/dashboard/access" prefetch={false}>
              {copy.giveRole}
            </Link>
          ) : null}
        </p>
        {initial.canEdit ? <p>{copy.warnings}</p> : null}
      </div>

      {machines.length === 0 ? (
        <section className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
          <h2 className="text-base font-semibold">{copy.empty}</h2>
          <p className="text-muted-foreground text-sm">{initial.canEdit ? copy.emptyHelp : copy.emptyReader}</p>
          {initial.canEdit ? addMachine : null}
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">{copy.filters}</legend>
              {filters.map(({ id, label }) => {
                const count = machines.filter(inFilter[id]).length;
                // A filter with nothing in it is left out, so the page shows only what there is.
                return count === 0 && id !== "all" && id !== filter ? null : (
                  <Button
                    key={id}
                    size="sm"
                    variant={filter === id ? "default" : "outline"}
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label} <span className="tabular-nums">{numbers.format(count)}</span>
                  </Button>
                );
              })}
            </fieldset>
            <Input
              className="w-full sm:ms-auto sm:w-64"
              type="search"
              aria-label={copy.search}
              placeholder={copy.search}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {shown.length === 0 ? <p className="text-muted-foreground text-sm">{copy.noMatch}</p> : null}
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {shown.map((machine) => (
              <li key={machine.id}>
                <MachineCard
                  locale={locale}
                  copy={copy}
                  machine={machine}
                  breakdown={breakdowns.find((one) => one.machineId === machine.id && one.state === "open")}
                  service={services.find(({ id }) => id === machine.id)}
                  canEdit={initial.canEdit}
                  busyPaper={busyPaper}
                  problem={problem}
                  onEdit={setEditing}
                  onShare={share}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => (open ? undefined : setEditing(null))}>
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
          dir={locale === "ar" ? "rtl" : "ltr"}
          lang={locale}
        >
          {editing ? (
            <>
              <DialogHeader>
                <DialogTitle>{dialogTitle(editing, copy, locale)}</DialogTitle>
                <DialogDescription dir="auto" className={editing.kind === "machine" ? "sr-only" : undefined}>
                  {editing.kind === "paper" ? `${editing.machine.name} · ${editing.machine.code}` : copy.intro}
                </DialogDescription>
              </DialogHeader>
              {editing.kind === "machine" ? (
                <MachineForm
                  locale={locale}
                  machine={editing.machine}
                  sites={initial.sites}
                  onCancel={() => setEditing(null)}
                  onSaved={(saved) => {
                    keep(saved);
                    setEditing(null);
                  }}
                />
              ) : (
                <PaperForm
                  locale={locale}
                  machine={editing.machine}
                  paper={editing.paper}
                  renew={editing.renew}
                  onCancel={() => setEditing(null)}
                  onSaved={(saved) => {
                    keep(saved);
                    setEditing(null);
                  }}
                />
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function dialogTitle(editing: Editing, copy: EquipmentCopy, locale: DashboardLocale): string {
  if (editing.kind === "machine") return editing.machine ? copy.machineTitleChange : copy.machineTitleNew;
  if (!editing.paper) return copy.paperTitleNew;
  return fillText(editing.renew ? copy.paperTitleRenew : copy.paperTitleChange, {
    paper: paperName(editing.paper, locale),
  });
}

type CardProps = {
  locale: DashboardLocale;
  copy: EquipmentCopy;
  machine: Machine;
  breakdown?: Breakdown;
  service?: ServiceMachine;
  canEdit: boolean;
  busyPaper: string;
  problem: { paperId: string; text: string } | null;
  onEdit: (editing: Editing) => void;
  onShare: (paper: Paper, shared: boolean) => void;
};

function MachineCard(props: CardProps) {
  const { locale, copy, machine, breakdown, service, canEdit, busyPaper, problem, onEdit, onShare } = props;
  const rented = machine.rentedFrom ? fillText(copy.rentedFrom, { company: machine.rentedFrom }) : copy.rented;
  const stopping = machine.papers.filter((paper) => paper.mustHave && paper.daysLeft < 0);
  return (
    <article className="bg-card rounded-lg border">
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold" dir="auto">
              {machine.name}
            </h2>
            <p className="text-muted-foreground text-sm">
              <bdi>{machine.code}</bdi>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <StatusBadge status={STATUS_BADGE[machine.status]} locale={locale}>
              {copy.status[machine.status]}
            </StatusBadge>
            {canEdit ? (
              <Button size="sm" variant="outline" onClick={() => onEdit({ kind: "machine", machine })}>
                <Pencil aria-hidden />
                {copy.changeMachine}
              </Button>
            ) : null}
          </div>
        </div>
        <p className="text-sm">
          <bdi>{machine.project ?? copy.yard}</bdi>
          {machine.placeNote ? (
            <>
              {" · "}
              <bdi>{machine.placeNote}</bdi>
            </>
          ) : null}
          <span className="text-muted-foreground block">
            <bdi>{machine.ownership === "owned" ? copy.owned : rented}</bdi>
            {machine.rentEndsOn ? ` ${fillText(copy.rentUntil, { date: dayText(machine.rentEndsOn, locale) })}` : null}
          </span>
        </p>
        {machine.booking ? (
          <p className="text-sm" dir="auto">
            {fillText(copy.bookedFor[machine.booking.state], {
              project: machine.booking.project,
              from: dayText(machine.booking.fromOn, locale),
              until: dayText(machine.booking.untilOn, locale),
            })}
          </p>
        ) : null}
        {machine.status === "stopped" && breakdown ? (
          <Link
            className="flex gap-2 text-sm underline underline-offset-4"
            href={`/dashboard/company/equipment/breakdowns#breakdown-${breakdown.id}`}
            prefetch={false}
          >
            <TriangleAlert aria-hidden className="text-warning mt-0.5 size-4 shrink-0" />
            {fillText(copy.stoppedSince, {
              when: formatProjectDateTime(breakdown.stoppedAt, locale, "Africa/Cairo"),
              time: durationText(breakdown.minutesLost, locale),
            })}
          </Link>
        ) : null}
        {machine.onList && service ? <ServiceLine locale={locale} copy={copy} service={service} /> : null}
        {machine.blocked && machine.onList ? (
          <div className="bg-destructive-bg text-destructive flex gap-2 rounded-md p-3 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p>
              <strong className="font-semibold">{copy.blocked}</strong>
              <span className="block">
                {fillText(copy.blockedWhy, {
                  paper: stopping.map((paper) => paperName(paper, locale)).join(locale === "ar" ? "، " : ", "),
                })}
              </span>
            </p>
          </div>
        ) : null}
      </div>
      <div className="border-t px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">{copy.papers}</h3>
          {canEdit ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onEdit({ kind: "paper", machine, paper: null, renew: false })}
            >
              <Plus aria-hidden />
              {copy.addPaper}
            </Button>
          ) : null}
        </div>
        {machine.papers.length === 0 ? (
          <p className="text-muted-foreground py-2 text-sm">{copy.noPapers}</p>
        ) : (
          <ul className="divide-y">
            {machine.papers.map((paper) => (
              <PaperRow
                key={paper.id}
                locale={locale}
                copy={copy}
                machine={machine}
                paper={paper}
                canEdit={canEdit}
                busy={busyPaper === paper.id}
                error={problem?.paperId === paper.id ? problem.text : ""}
                onEdit={onEdit}
                onShare={onShare}
              />
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

/** The day planned for its next service, or that one is due; nothing when neither is so. */
function ServiceLine({ locale, copy, service }: Pick<CardProps, "locale" | "copy"> & { service: ServiceMachine }) {
  const next = service.planned.find(({ missed }) => !missed);
  const state = service.count?.state;
  let text: string | null = null;
  if (next) text = fillText(copy.service.planned, { date: dayText(next.fromOn, locale) });
  else if (state === "due" || state === "soon") text = copy.service[state];
  return text ? (
    <Link
      className="flex gap-2 text-sm underline underline-offset-4"
      href={`/dashboard/company/equipment/services#${service.id}`}
      prefetch={false}
    >
      <CalendarClock aria-hidden className={`mt-0.5 size-4 shrink-0 ${state === "due" ? "text-warning" : ""}`} />
      {text}
    </Link>
  ) : null;
}

function PaperRow({
  locale,
  copy,
  machine,
  paper,
  canEdit,
  busy,
  error,
  onEdit,
  onShare,
}: Pick<CardProps, "locale" | "copy" | "machine" | "canEdit" | "onEdit" | "onShare"> & {
  paper: Paper;
  busy: boolean;
  error: string;
}) {
  const left = paperTimeLeft(paper.daysLeft, locale);
  const name = paperName(paper, locale);
  const canShare = canEdit && paper.canShare && machine.contractId !== null && machine.onList;
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="font-medium">
            <bdi>{name}</bdi>
            {paper.mustHave ? <span className="text-muted-foreground font-normal"> · {copy.mustHave}</span> : null}
          </p>
          <p className="text-muted-foreground">
            {paper.holderName ? (
              <>
                <bdi>{paper.holderName}</bdi>
                {" · "}
              </>
            ) : null}
            {fillText(copy.validUntil, { date: dayText(paper.validUntil, locale) })}
          </p>
        </div>
        <StatusBadge status={left.status} locale={locale}>
          {left.text}
        </StatusBadge>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <a
            href={`/api/company/equipment-papers/${paper.id}/content`}
            target="_blank"
            rel="noopener"
            aria-label={fillText(copy.openPaper, { paper: name })}
          >
            <FileText aria-hidden />
            {copy.open}
          </a>
        </Button>
        {canEdit ? (
          <>
            <Button
              size="sm"
              variant={left.status === "approved" ? "outline" : "default"}
              onClick={() => onEdit({ kind: "paper", machine, paper, renew: true })}
            >
              <RefreshCw aria-hidden />
              {copy.renew}
            </Button>
            <Button size="sm" variant="outline" onClick={() => onEdit({ kind: "paper", machine, paper, renew: false })}>
              <Pencil aria-hidden />
              {copy.changeMachine}
            </Button>
          </>
        ) : null}
        {canShare ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onShare(paper, paper.shared !== "yes")}>
            <Share2 aria-hidden />
            {{ yes: copy.stopSharing, old: copy.shareNew, no: copy.share }[paper.shared]}
          </Button>
        ) : null}
      </div>
      {paper.shared === "no" ? null : (
        <p className="text-muted-foreground text-xs">{paper.shared === "yes" ? copy.sharedYes : copy.sharedOld}</p>
      )}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {paper.oldCopies.length > 0 ? (
        <details className="text-sm">
          <summary className="text-muted-foreground w-fit cursor-pointer">{copy.oldCopies}</summary>
          <ul className="mt-1 space-y-1">
            {paper.oldCopies.map((old) => (
              <li key={old.id}>
                <a
                  className="underline underline-offset-4"
                  href={`/api/company/equipment-papers/${old.id}/content`}
                  target="_blank"
                  rel="noopener"
                >
                  {fillText(copy.oldCopy, { date: dayText(old.validUntil, locale) })}
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

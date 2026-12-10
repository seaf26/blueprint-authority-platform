import Link from "next/link";

import { ChevronRight } from "lucide-react";

import { interpolate } from "@/lib/i18n/dashboard-locale";
import type { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import type { ProjectPart } from "@/navigation/sidebar/project-parts";
import type { ProjectStageId } from "@/navigation/sidebar/project-route";
import { PROJECT_STAGE_ICONS } from "@/navigation/sidebar/project-stage-icons";

import type { ProjectStatus } from "../_home/load-project-status";

// The parts of a project as Home and the project's Overview both show them.

type ProjectsCopy = (typeof roleHomeCopy)["en"]["projects"];

export type ProjectStageKey = "design" | "tenderReady" | "contractDraft" | "contractActive" | "siteActive";
export const STAGE_ORDER: readonly ProjectStageKey[] = [
  "design",
  "tenderReady",
  "contractDraft",
  "contractActive",
  "siteActive",
];

export type PartLine = {
  readonly label: string;
  readonly value: string;
  readonly note?: string | null;
  readonly alert?: boolean;
};

export type PartLines = Partial<Record<ProjectStageId, readonly PartLine[]>>;

/** Where a project is: five steps from design to site works, the reached ones filled. Wording comes from the stage names, not colour alone. */
export function StageBar({
  stage,
  copy,
  numbers,
}: {
  readonly stage: ProjectStageKey;
  readonly copy: ProjectsCopy;
  readonly numbers: Intl.NumberFormat;
}) {
  const step = STAGE_ORDER.indexOf(stage) + 1;
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden="true" className="flex gap-1">
        {STAGE_ORDER.map((key, index) => (
          <span className={`h-1 flex-1 rounded-full ${index < step ? "bg-primary" : "bg-border"}`} key={key} />
        ))}
      </div>
      <p className="text-muted-foreground flex justify-between gap-2 text-[0.8125rem]">
        <span>
          {copy.stage}: <span className="text-foreground font-medium">{copy.stages[stage]}</span>
        </span>
        <span className="tabular-nums">{interpolate(copy.stageOf, { step: numbers.format(step) })}</span>
      </p>
    </div>
  );
}

/** The live figures each part's tile shows. Only figures the person can read; a part with none says what it holds. */
export function statusLines(
  status: ProjectStatus | null,
  copy: ProjectsCopy["status"],
  numbers: Intl.NumberFormat,
): PartLines {
  if (!status) return {};
  const n = (value: number) => numbers.format(value);
  const lines: { design: PartLine[]; payments: PartLine[]; site: PartLine[] } = { design: [], payments: [], site: [] };

  const design = status.design;
  if (design && design.approvedPercent !== null) {
    const note =
      [
        design.awaitingCeo > 0 ? interpolate(copy.awaitingCeo, { count: n(design.awaitingCeo) }) : null,
        design.openComments > 0 ? interpolate(copy.openComments, { count: n(design.openComments) }) : null,
      ]
        .filter(Boolean)
        .join(" · ") || null;
    lines.design.push({
      label: copy.design,
      value: `${n(design.approvedPercent)}%`,
      note,
      alert: design.awaitingCeo > 0,
    });
  }

  const payments = status.payments;
  if (payments) {
    lines.payments.push({
      label: copy.payments,
      value: payments.certificates > 0 ? n(payments.certificates) : copy.none,
      note:
        payments.certificates > 0
          ? interpolate(copy.paidOf, { paid: n(payments.paid), total: n(payments.certificates) })
          : null,
    });
  }

  const site = status.site;
  if (site) {
    lines.site.push({
      label: copy.ncrs,
      value: site.openNcrs > 0 ? n(site.openNcrs) : copy.none,
      note: site.lateNcrs > 0 ? interpolate(copy.late, { count: n(site.lateNcrs) }) : null,
      alert: site.lateNcrs > 0,
    });
    if (site.openRfis !== null)
      lines.site.push({ label: copy.rfis, value: site.openRfis > 0 ? n(site.openRfis) : copy.none });
    if (site.openRisks !== null)
      lines.site.push({
        label: copy.risks,
        value: site.openRisks > 0 ? n(site.openRisks) : copy.none,
        note: site.highRisks ? interpolate(copy.high, { count: n(site.highRisks) }) : null,
        alert: Boolean(site.highRisks),
      });
  }
  if (status.firstTimePass !== null)
    lines.site.push({ label: copy.pass, value: `${n(status.firstTimePass)}%`, note: copy.passNote });
  return lines;
}

/** The project's parts as tiles: icon and name (as in the side menu), then live figures or what the part holds. */
export function PartTiles({
  projectLabel,
  parts,
  lines,
  copy,
}: {
  readonly projectLabel: string;
  readonly parts: readonly ProjectPart[];
  readonly lines: PartLines;
  readonly copy: ProjectsCopy;
}) {
  return (
    <nav aria-label={interpolate(copy.partsLabel, { project: projectLabel })}>
      <ul className="grid grid-cols-1 gap-3 min-[30rem]:grid-cols-2 lg:grid-cols-3">
        {parts.map((part) => {
          const Icon = PROJECT_STAGE_ICONS[part.id];
          const shown = lines[part.id] ?? [];
          return (
            <li className="flex" key={part.id}>
              <Link
                className="group bg-background hover:border-foreground/50 focus-visible:outline-ring flex min-h-24 w-full flex-col gap-2.5 rounded-md border p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                href={part.url}
                prefetch={false}
              >
                <span className="flex items-center gap-2.5">
                  <Icon aria-hidden="true" className="text-muted-foreground size-[1.125rem] shrink-0" />
                  <span className="text-base leading-6 font-semibold">{part.title}</span>
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground group-hover:text-foreground ms-auto size-4 shrink-0 transition-colors rtl:rotate-180"
                  />
                </span>
                {shown.length === 0 ? (
                  <span className="text-muted-foreground text-[0.8125rem] leading-5">{copy.parts[part.id]}</span>
                ) : (
                  <span className="flex flex-col gap-1.5">
                    {shown.map((line) => (
                      <span className="flex flex-col" key={line.label}>
                        <span className="flex items-baseline justify-between gap-3 text-[0.8125rem] leading-5">
                          <span className="text-muted-foreground">{line.label}</span>
                          <span className="shrink-0 font-semibold tabular-nums">{line.value}</span>
                        </span>
                        {line.note ? (
                          <span
                            className={
                              line.alert ? "text-destructive text-xs font-medium" : "text-muted-foreground text-xs"
                            }
                          >
                            {line.note}
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The same parts as a row of small links, for the compact cards of a longer project list. */
export function PartLinks({
  projectLabel,
  parts,
  copy,
}: {
  readonly projectLabel: string;
  readonly parts: readonly ProjectPart[];
  readonly copy: ProjectsCopy;
}) {
  return (
    <nav aria-label={interpolate(copy.partsLabel, { project: projectLabel })} className="border-t pt-4">
      <ul className="flex flex-wrap gap-2">
        {parts.map((part) => {
          const Icon = PROJECT_STAGE_ICONS[part.id];
          return (
            <li key={part.id}>
              <Link
                className="hover:border-foreground/50 focus-visible:outline-ring flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                href={part.url}
                prefetch={false}
              >
                <Icon aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0" />
                {part.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

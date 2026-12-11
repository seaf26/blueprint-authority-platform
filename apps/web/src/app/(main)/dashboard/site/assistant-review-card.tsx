"use client";

import type { ReactNode } from "react";

import { cn } from "cn";
import { CheckIcon, CircleAlertIcon, EyeIcon, MinusIcon, PencilIcon } from "lucide-react";

import type { SiteAssistantWords } from "./site-inspection-assistant";

export type AssistantReviewRow = {
  field: string;
  label: string;
  value: string;
  missing?: string;
  /** An empty optional line shows "None" instead of asking to fill it in (daily report). */
  optional?: boolean;
};

/** The words the card needs; every Snap and speak copy (inspection, RFI, NCR, daily report) has them. */
export type AssistantReviewWords = Pick<
  SiteAssistantWords,
  "reviewTitle" | "reviewHelp" | "reviewBadge" | "missing" | "checkPhoto"
> & { none?: string };

/**
 * Spec 351: the "Check and send" card shown under Snap and speak on the RFI and NCR forms (design C, owner 8 Dec 2026).
 * One line per field; tapping a line opens the full form at that field.
 */
export function AssistantReviewCard({
  id,
  words,
  rows,
  observations,
  onEdit,
  children,
}: {
  id: string;
  words: AssistantReviewWords;
  rows: AssistantReviewRow[];
  observations: string[];
  onEdit: (field: string) => void;
  /** Extra content under the lines, such as the kept voice notes. */
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="bg-card flex flex-col overflow-hidden rounded-xl border shadow-xs"
      data-testid={id}
    >
      <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex flex-col gap-0.5">
          <h3 id={`${id}-title`} className="font-medium">
            {words.reviewTitle}
          </h3>
          <p className="text-muted-foreground text-xs">{words.reviewHelp}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 text-primary px-2.5 py-1 text-xs font-medium">
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          {words.reviewBadge}
        </span>
      </div>
      <ul className="flex flex-col divide-y">
        {rows.map((row) => (
          <li key={row.field}>
            <button
              type="button"
              onClick={() => onEdit(row.field)}
              className="group hover:bg-muted/60 focus-visible:ring-ring/50 flex w-full items-start gap-3 px-3 py-2.5 text-start transition-colors focus-visible:ring-3 focus-visible:outline-none focus-visible:ring-inset"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full",
                  row.value && "bg-primary/10 text-primary",
                  !row.value && row.optional && "bg-muted text-muted-foreground",
                  !row.value && !row.optional && "bg-destructive/10 text-destructive",
                )}
              >
                {row.value ? <CheckIcon className="size-3" /> : null}
                {!row.value && row.optional ? <MinusIcon className="size-3" /> : null}
                {!row.value && !row.optional ? <CircleAlertIcon className="size-3" /> : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-muted-foreground text-xs">{row.label}</span>
                <span
                  dir="auto"
                  className={
                    row.value || row.optional ? "line-clamp-4 text-sm whitespace-pre-line" : "text-destructive text-sm"
                  }
                >
                  {row.value || (row.optional ? (words.none ?? "") : row.missing || words.missing)}
                </span>
              </span>
              <PencilIcon
                aria-hidden
                className="text-muted-foreground mt-0.5 size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </button>
          </li>
        ))}
      </ul>
      {children ? <div className="flex flex-col gap-1.5 border-t px-3 py-2.5">{children}</div> : null}
      {observations.length ? (
        <div className="flex gap-2 border-t px-3 py-2.5 text-sm" role="note">
          <EyeIcon aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">{words.checkPhoto}</p>
            <ul className="list-disc ps-5">
              {observations.map((note) => (
                <li key={note} dir="auto">
                  {note}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}

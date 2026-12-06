import type { ReactNode } from "react";

import { cn } from "cn";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** The one status vocabulary for every module. Map module-specific states onto these six. */
export const STATUS_KEYS = ["pending", "in-review", "approved", "at-risk", "overdue", "rejected"] as const;
export type StatusKey = (typeof STATUS_KEYS)[number];

const STATUS_STYLE: Record<StatusKey, { readonly tone: string; readonly glyph: string }> = {
  pending: { tone: "bg-muted text-muted-foreground", glyph: "\u25CB" },
  "in-review": { tone: "bg-info-bg text-info", glyph: "\u25D0" },
  approved: { tone: "bg-success-bg text-success", glyph: "\u2713" },
  "at-risk": { tone: "bg-warning-bg text-warning", glyph: "\u25B2" },
  overdue: { tone: "bg-destructive-bg text-destructive", glyph: "!" },
  rejected: { tone: "bg-destructive-bg text-destructive", glyph: "\u2715" },
};

/** Default labels, used when a page has no more specific wording. Pass children to override. */
export const STATUS_LABELS: Record<DashboardLocale, Record<StatusKey, string>> = {
  en: {
    pending: "Pending",
    "in-review": "In review",
    approved: "Approved",
    "at-risk": "At risk",
    overdue: "Overdue",
    rejected: "Rejected",
  },
  ar: {
    pending: "قيد الانتظار",
    "in-review": "قيد المراجعة",
    approved: "معتمد",
    "at-risk": "معرّض للتأخر",
    overdue: "متأخر",
    rejected: "مرفوض",
  },
};

type StatusBadgeProps = {
  readonly status: StatusKey;
  readonly locale?: DashboardLocale;
  /** The visible label. Defaults to the standard label for the status in the given locale. */
  readonly children?: ReactNode;
  readonly className?: string;
};

/** A status is never shown by colour alone: each state has its own glyph and a text label. */
export function StatusBadge({ status, locale = "en", children, className }: StatusBadgeProps) {
  const style = STATUS_STYLE[status];
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-sm px-2 text-xs font-semibold whitespace-nowrap",
        style.tone,
        className,
      )}
    >
      <span aria-hidden="true">{style.glyph}</span>
      {children ?? STATUS_LABELS[locale][status]}
    </span>
  );
}

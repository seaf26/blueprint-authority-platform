import { cn } from "cn";

import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import type { DisciplineFreezeState } from "../projects/portfolio-overview.mjs";

/** One discipline's freeze state as a black-and-white chip: solid when frozen, outlined otherwise, dashed when not started. */
export function FreezeChip({
  locale,
  label,
  fullLabel,
  state,
}: {
  locale: DashboardLocale;
  label?: string;
  fullLabel: string;
  state: DisciplineFreezeState;
}) {
  const stateLabel = dashboardMessages[locale].workspace.projectList.freezeStates[state];
  return (
    <span
      title={`${fullLabel}: ${stateLabel}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs",
        state === "frozen" && "border-foreground bg-foreground text-background",
        (state === "blocked" || state === "stale") && "border-foreground font-semibold",
        state === "none" && "text-muted-foreground border-dashed",
      )}
    >
      {label ? (
        <>
          <span className="font-medium">{label}</span>
          <span aria-hidden="true">·</span>
        </>
      ) : null}
      <span>{stateLabel}</span>
    </span>
  );
}

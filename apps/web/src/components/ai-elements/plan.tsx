import type { ReactNode } from "react";

import { CircleCheckIcon, CircleDotIcon, CircleIcon, CircleSlashIcon, RouteIcon } from "lucide-react";

import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

/** Logical (right-to-left safe) placement for the indented rule under an open Trace row. */
export const TRACE_CONTENT_RTL =
  "rtl:ml-0 rtl:mr-[calc(--spacing(2)-1px)] rtl:border-l-0 rtl:border-r rtl:pl-1 rtl:pr-4";

export type PlanStepStatus = "done" | "running" | "pending" | "skipped" | "error";

/**
 * The AI Elements "Plan" pattern (ui.shadcn.com/docs/ai-elements/base/plan) on Trace: the steps the agent plans to take
 * and how far it has got, folded under one "Plan · 1 of 3 done" line.
 */
export function Plan({
  title,
  progress,
  running = false,
  steps,
  defaultOpen = true,
}: {
  title: ReactNode;
  /** Such as "1 of 3 done", already in the reader's language. */
  progress?: ReactNode;
  running?: boolean;
  steps: { key: string; title: ReactNode; status: PlanStepStatus }[];
  defaultOpen?: boolean;
}) {
  return (
    <Trace data-slot="plan">
      <TraceCollapsible defaultOpen={defaultOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={running ? "running" : undefined}>
            <TraceIcon>
              <RouteIcon />
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
            {progress ? <TraceDescription>{progress}</TraceDescription> : null}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className={TRACE_CONTENT_RTL}>
          <Trace>
            {steps.map((step) => (
              <TraceLine
                key={step.key}
                status={
                  step.status === "pending" || step.status === "skipped"
                    ? "pending"
                    : step.status === "running" && running
                      ? "running"
                      : step.status === "error"
                        ? "error"
                        : undefined
                }
              >
                <TraceIcon>
                  {step.status === "done" ? (
                    <CircleCheckIcon />
                  ) : step.status === "running" ? (
                    <CircleDotIcon />
                  ) : step.status === "skipped" || step.status === "error" ? (
                    <CircleSlashIcon />
                  ) : (
                    <CircleIcon />
                  )}
                </TraceIcon>
                <TraceTitle>{step.title}</TraceTitle>
              </TraceLine>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

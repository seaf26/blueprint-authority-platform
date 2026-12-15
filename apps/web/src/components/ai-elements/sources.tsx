import type { ComponentProps, ReactElement, ReactNode } from "react";

import { cn } from "cn";
import { BookOpenIcon } from "lucide-react";

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

import { TRACE_CONTENT_RTL } from "./plan";

/**
 * The AI Elements "Sources" pattern (ui.shadcn.com/docs/ai-elements/base/sources) on Trace: one "Based on 3 records"
 * line that opens into the numbered records the answer used.
 */
export function Sources({
  title,
  defaultOpen = true,
  children,
}: {
  title: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <Trace data-slot="sources">
      <TraceCollapsible defaultOpen={defaultOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <BookOpenIcon />
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className={cn("text-foreground", TRACE_CONTENT_RTL)}>
          <ol className="grid gap-1.5 sm:grid-cols-2">{children}</ol>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

/** The look of one source row; pass it to the link or span that holds the row. */
export function sourceRowClass(open: boolean) {
  return cn(
    "flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors",
    open ? "hover:bg-muted" : "text-muted-foreground border-dashed",
  );
}

export function SourceNumber({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "bg-muted grid size-5 shrink-0 place-items-center rounded-md border text-[11px] font-medium tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The AI Elements "Inline Citation" pattern (ui.shadcn.com/docs/ai-elements/base/inline-citation): a small number in
 * the sentence that opens the source on click and shows what it is on hover.
 */
export function InlineCitation({ trigger, children }: { trigger: ReactElement; children: ReactNode }) {
  return (
    <HoverCard closeDelay={100} openDelay={150}>
      <HoverCardTrigger asChild>{trigger}</HoverCardTrigger>
      <HoverCardContent className="flex w-72 flex-col gap-1 text-xs" side="top">
        {children}
      </HoverCardContent>
    </HoverCard>
  );
}

export const inlineCitationClass =
  "bg-muted text-foreground hover:bg-accent mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md border px-1 align-text-top text-[11px] leading-none font-medium tabular-nums";

import type { ComponentProps, ReactNode } from "react";

import { cn } from "cn";

/**
 * The AI Elements "Confirmation" pattern (ui.shadcn.com/docs/ai-elements/base/confirmation): one action the agent wants
 * to take, waiting for the person to approve or deny it. Spec 357: nothing is filled or sent until the person confirms.
 * `state` drives the look: waiting shows the actions, accepted and rejected show the outcome line instead.
 */
export function Confirmation({
  state,
  className,
  ...props
}: ComponentProps<"div"> & { state: "waiting" | "accepted" | "rejected" | "failed" }) {
  return (
    <div
      className={cn(
        "bg-card flex flex-col gap-2 rounded-xl border p-3 text-sm shadow-xs transition-colors",
        state === "accepted" && "border-primary/40",
        state === "rejected" && "bg-muted/40 text-muted-foreground shadow-none",
        state === "failed" && "border-destructive/40",
        className,
      )}
      data-slot="confirmation"
      data-state={state}
      {...props}
    />
  );
}

export function ConfirmationHeader({
  icon,
  className,
  children,
  ...props
}: ComponentProps<"div"> & { icon?: ReactNode }) {
  return (
    <div
      className={cn("flex min-w-0 items-center gap-2 font-medium", className)}
      data-slot="confirmation-header"
      {...props}
    >
      {icon ? (
        <span
          aria-hidden
          className="bg-primary/10 text-primary grid size-7 shrink-0 place-items-center rounded-md [&_svg]:size-4"
        >
          {icon}
        </span>
      ) : null}
      {children}
    </div>
  );
}

export function ConfirmationBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1", className)} data-slot="confirmation-body" dir="auto" {...props} />;
}

export function ConfirmationActions({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-slot="confirmation-actions" {...props} />
  );
}

/** The outcome line once the person has answered (or the step could not be prepared). */
export function ConfirmationOutcome({
  icon,
  tone = "default",
  className,
  children,
  ...props
}: ComponentProps<"div"> & { icon?: ReactNode; tone?: "default" | "muted" | "error" }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 text-xs [&_svg]:size-4 [&_svg]:shrink-0",
        tone === "muted" && "text-muted-foreground",
        tone === "error" && "text-destructive",
        className,
      )}
      data-slot="confirmation-outcome"
      role={tone === "error" ? "alert" : undefined}
      {...props}
    >
      {icon}
      {children}
    </div>
  );
}

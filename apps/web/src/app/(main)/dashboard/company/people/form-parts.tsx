"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CompanyPeopleCopy } from "@/lib/i18n/company-people-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export const fieldClass =
  "min-h-11 w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-70 md:min-h-10";
/** Big enough for a finger on a phone. */
export const tapClass = "min-h-11 px-3 md:min-h-9";

export type Message = { kind: "ok" | "error"; text: string };

export function MessageLine({ message }: { readonly message: Message | null }) {
  if (!message) return null;
  return (
    <p
      className={`rounded-md border px-3 py-2 text-sm ${message.kind === "error" ? "border-destructive/40 bg-destructive-bg text-destructive" : ""}`}
      role={message.kind === "ok" ? "status" : "alert"}
    >
      {message.text}
    </p>
  );
}

export function FormField({
  label,
  hint,
  wide,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly wide?: boolean;
  readonly children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the field is passed in as the child.
    <label className={`grid min-w-0 content-start gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}>
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
    </label>
  );
}

/** One form in a window: title, fields, the error next to the buttons, Save and Cancel. */
export function FormDialog({
  open,
  onClose,
  locale,
  copy,
  title,
  hint,
  error,
  pending,
  onSubmit,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly locale: DashboardLocale;
  readonly copy: Pick<CompanyPeopleCopy, "save" | "saving" | "cancel">;
  readonly title: string;
  readonly hint?: string;
  readonly error: string | null;
  readonly pending: boolean;
  readonly onSubmit: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        className="max-h-[90svh] overflow-y-auto sm:max-w-xl"
        dir={locale === "ar" ? "rtl" : "ltr"}
        lang={locale}
        showCloseButton={false}
        {...(hint ? {} : { "aria-describedby": undefined })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {hint ? <DialogDescription>{hint}</DialogDescription> : null}
        </DialogHeader>
        <form
          className="grid gap-4"
          // Staff details and ID numbers are never kept on the device with the half-written forms (spec 368).
          data-no-draft=""
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) onSubmit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">{children}</div>
          <MessageLine message={error ? { kind: "error", text: error } : null} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className={tapClass} disabled={pending}>
              {pending ? copy.saving : copy.save}
            </Button>
            <Button type="button" variant="outline" className={tapClass} disabled={pending} onClick={onClose}>
              {copy.cancel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

/** One open step under a price request: its fields, what went wrong, and two buttons. */
export function StepPanel({
  title,
  confirm,
  saving,
  close,
  disabled = false,
  onConfirm,
  onClose,
  children,
}: {
  title: ReactNode;
  confirm: string;
  saving: string;
  close: string;
  disabled?: boolean;
  /** Answers null when it worked, else the sentence to show. */
  onConfirm: () => Promise<string | null>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const top = useRef<HTMLFormElement>(null);

  // The step opens under the offers: bring it into view and tell a screen reader where it is.
  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest" });
    top.current?.focus({ preventScroll: true });
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    const failed = await onConfirm();
    setBusy(false);
    if (failed) setProblem(failed);
    else onClose();
  }

  return (
    <form ref={top} tabIndex={-1} onSubmit={submit} noValidate className="grid gap-4 border-t pt-4 outline-none">
      <h3 className="font-semibold">{title}</h3>
      {children}
      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || disabled}>
          {busy ? saving : confirm}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {close}
        </Button>
      </div>
    </form>
  );
}

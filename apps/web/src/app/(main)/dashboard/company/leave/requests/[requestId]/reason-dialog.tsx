"use client";

import { useState } from "react";

import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../../../people/form-parts";

/** A step that needs a few words: refusing or cancelling. `onSend` answers with the error to show, or null. */
export function ReasonDialog({
  title,
  hint,
  action,
  locale,
  onClose,
  onSend,
}: {
  readonly title: string;
  readonly hint: string;
  readonly action: string;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSend: (reason: string) => Promise<string | null>;
}) {
  const copy = companyLeaveCopy[locale];
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    if (!reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const problem = await onSend(reason.trim());
    setPending(false);
    setError(problem);
  }

  return (
    <FormDialog
      open
      copy={{ save: action, saving: copy.saving, cancel: copy.close }}
      error={error}
      hint={hint}
      locale={locale}
      pending={pending}
      title={title}
      onClose={onClose}
      onSubmit={send}
    >
      <FormField wide label={copy.why}>
        <textarea
          className={fieldClass}
          maxLength={500}
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}

"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { concreteCopy } from "@/lib/site/concrete";

function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

/** The consultant's over-contract tolerance (spec 343): empty shows the figures only. */
export function ToleranceForm({
  locale,
  contractId,
  tolerancePercent,
  recordVersion,
}: {
  locale: DashboardLocale;
  contractId: string;
  tolerancePercent: number | null;
  recordVersion: number;
}) {
  const copy = concreteCopy[locale];
  const router = useRouter();
  const [value, setValue] = useState(tolerancePercent === null ? "" : String(tolerancePercent));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    const percent = trimmed === "" ? null : Number(trimmed);
    if (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 100)) {
      setMessage(copy.invalid);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/contracts/${contractId}/site-concrete/tolerance`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify({ recordVersion, tolerancePercent: percent }),
      });
      const payload = (await response.json().catch(() => null)) as { code?: string } | null;
      if (response.ok) {
        setMessage(copy.saved);
        router.refresh();
      } else if (payload?.code === "VERSION_CONFLICT") setMessage(copy.conflict);
      else if (payload?.code === "VALIDATION_FAILED") setMessage(copy.invalid);
      else if (response.status === 403) setMessage(copy.forbidden);
      else setMessage(copy.failed);
    } catch {
      setMessage(copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {copy.tolerance}
        <span className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            max={100}
            step="0.5"
            inputMode="decimal"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="bg-background h-9 w-28 rounded-md border px-3 text-sm"
          />
          %
        </span>
      </label>
      <Button type="submit" variant="outline" disabled={busy}>
        {busy ? copy.saving : copy.save}
      </Button>
      <p className="text-muted-foreground w-full text-xs">{message ?? copy.toleranceHint}</p>
    </form>
  );
}

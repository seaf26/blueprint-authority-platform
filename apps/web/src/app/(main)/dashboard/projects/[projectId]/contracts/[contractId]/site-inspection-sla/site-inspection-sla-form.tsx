"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Props = {
  locale: DashboardLocale;
  configuration: {
    contractId: string;
    businessVersion: number;
    recordVersion: number;
    workItems: Array<{ id: string; itemCode: string; label: string }>;
  };
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function SiteInspectionSlaForm({ locale, configuration }: Props) {
  const copy = dashboardMessages[locale].workspace.siteInspectionSla;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const router = useRouter();
  const commandId = useRef("");
  const [standardHours, setStandardHours] = useState("");
  const [complexHours, setComplexHours] = useState("");
  const [classifications, setClassifications] = useState<Record<string, "" | "standard" | "complex">>(() =>
    Object.fromEntries(configuration.workItems.map((item) => [item.id, ""])),
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const standard = Number(standardHours);
    const complex = Number(complexHours);
    const workItems = configuration.workItems.map((item) => ({
      workItemId: item.id,
      inspectionClass: classifications[item.id],
    }));
    if (
      !Number.isFinite(standard) ||
      standard <= 0 ||
      !Number.isFinite(complex) ||
      complex <= 0 ||
      workItems.some((item) => item.inspectionClass !== "standard" && item.inspectionClass !== "complex")
    ) {
      setMessage(copy.incomplete);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.missingCsrf);
      return;
    }
    commandId.current ||= crypto.randomUUID();
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(configuration.contractId)}/site-inspection-sla`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            commandId: commandId.current,
            expectedContractBusinessVersion: configuration.businessVersion,
            expectedContractRecordVersion: configuration.recordVersion,
            standardHours: standard,
            complexHours: complex,
            workItems,
          }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.status !== "configured") {
        const errors: Record<string, string> = {
          denied: copy.denied,
          inaccessible: copy.denied,
          conflict: copy.conflict,
          invalid: copy.invalid,
          unauthenticated: copy.missingCsrf,
          unavailable: copy.failed,
        };
        setMessage(errors[body?.status] ?? copy.failed);
        return;
      }
      commandId.current = "";
      clearDirty("site-inspection-sla");
      setMessage(copy.saved);
      router.refresh();
    } catch {
      setMessage(copy.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent>
        {hasUnsavedChanges ? <p className="text-muted-foreground mb-4 text-sm" role="status">{copy.unsavedStatus}</p> : null}
        <form className="space-y-6" onSubmit={submit} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium" htmlFor="standard-hours">
              {copy.standardHours}
              <input
                id="standard-hours"
                className="bg-background h-10 rounded-md border px-3 text-sm"
                type="number"
                min="0.001"
                step="0.001"
                inputMode="decimal"
                value={standardHours}
                onChange={(event) => {
                  commandId.current = "";
                  markDirty("site-inspection-sla");
                  setStandardHours(event.target.value);
                }}
                disabled={pending}
                aria-describedby="hours-hint"
                required
              />
            </label>
            <label className="grid gap-2 text-sm font-medium" htmlFor="complex-hours">
              {copy.complexHours}
              <input
                id="complex-hours"
                className="bg-background h-10 rounded-md border px-3 text-sm"
                type="number"
                min="0.001"
                step="0.001"
                inputMode="decimal"
                value={complexHours}
                onChange={(event) => {
                  commandId.current = "";
                  markDirty("site-inspection-sla");
                  setComplexHours(event.target.value);
                }}
                disabled={pending}
                aria-describedby="hours-hint"
                required
              />
            </label>
          </div>
          <p id="hours-hint" className="text-muted-foreground text-sm">
            {copy.hoursHint}
          </p>
          <fieldset className="space-y-3">
            <legend className="font-medium">{copy.workItems}</legend>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-sm">{copy.workItemsHint}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => {
                  commandId.current = "";
                  markDirty("site-inspection-sla");
                  setClassifications((current) =>
                    Object.fromEntries(Object.keys(current).map((id) => [id, current[id] || "standard"])),
                  );
                }}
              >
                {copy.allStandard}
              </Button>
            </div>
            {configuration.workItems.map((item) => (
              <div key={item.id} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_13rem] sm:items-center">
                <p className="flex items-baseline gap-3 text-start text-sm">
                  <span className="text-muted-foreground shrink-0 font-mono tabular-nums" dir="ltr">
                    {item.itemCode}
                  </span>
                  <bdi className="font-medium">{item.label}</bdi>
                </p>
                <label className="sr-only" htmlFor={`classification-${item.id}`}>
                  {`${copy.workItems}: ${item.itemCode}`}
                </label>
                <select
                  id={`classification-${item.id}`}
                  className="bg-background h-10 rounded-md border px-3 text-sm"
                  value={classifications[item.id]}
                  onChange={(event) => {
                    commandId.current = "";
                    markDirty("site-inspection-sla");
                    setClassifications((current) => ({
                      ...current,
                      [item.id]: event.target.value as "" | "standard" | "complex",
                    }));
                  }}
                  disabled={pending}
                  required
                >
                  <option value="" disabled>
                    —
                  </option>
                  <option value="standard">{copy.standard}</option>
                  <option value="complex">{copy.complex}</option>
                </select>
              </div>
            ))}
          </fieldset>
          <Button type="submit" disabled={pending}>
            {pending ? copy.submitting : copy.submit}
          </Button>
          {message ? (
            <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
              {message}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

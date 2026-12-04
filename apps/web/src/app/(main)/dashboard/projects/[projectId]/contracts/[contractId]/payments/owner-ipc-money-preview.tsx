"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";

type Preview = {
  currency: string | null;
  retention_basis_points: number;
  gross_minor: number;
  retention_minor: number;
  net_minor: number;
  complete: boolean;
  payment_period_days?: number | null;
  payment_due_date?: string | null;
};

// Exact minor units shown in the currency's main unit, with the currency's own decimal places.
function money(minor: number, currency: string | null, locale: DashboardLocale): string {
  return formatMoneyMinor(minor, currency, locale);
}

/** Indicative gross, retention and net for a claim (certified quantity times contract rate), with one click to prefill the payable amount. */
export function OwnerIpcMoneyPreview({
  contractId,
  claimId,
  locale,
  disabled,
  onUse,
}: {
  contractId: string;
  claimId: string;
  locale: DashboardLocale;
  disabled: boolean;
  onUse: (amountMinor: number, currency: string) => void;
}) {
  const text = onboardingMessages[locale].ipcMoney;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(claimId)}/money-preview`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as { status?: string; data?: Preview } | null;
        if (!active) return;
        if (response.ok && body?.data) setPreview(body.data);
        else setFailed(true);
      } catch {
        if (active) setFailed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [contractId, claimId]);

  if (failed || preview === null) return failed ? <p className="text-muted-foreground text-xs">{text.unavailable}</p> : null;
  return (
    <section className="grid max-w-3xl gap-2 rounded-md border p-4 text-sm" aria-label={text.title}>
      <p className="font-medium">{text.title}</p>
      <dl className="grid gap-2 sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{text.gross}</dt>
          <dd>{money(preview.gross_minor, preview.currency, locale)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">
            {text.retention} ({preview.retention_basis_points / 100}%)
          </dt>
          <dd>{money(preview.retention_minor, preview.currency, locale)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{text.net}</dt>
          <dd className="font-medium">{money(preview.net_minor, preview.currency, locale)}</dd>
        </div>
      </dl>
      <p>
        <span className="text-muted-foreground">{text.dueDate}: </span>
        {preview.payment_due_date ? (
          <>
            <span className="font-medium">{new Date(`${preview.payment_due_date}T00:00:00Z`).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" })}</span>{" "}
            <span className="text-muted-foreground text-xs">{text.dueHelp.replace("{days}", preview.payment_period_days == null ? "" : new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(preview.payment_period_days))}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{text.noDueDate}</span>
        )}
      </p>
      <p className="text-muted-foreground text-xs">{preview.complete ? text.help : text.incomplete}</p>
      {preview.complete && preview.currency && preview.net_minor > 0 ? (
        <div>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onUse(preview.net_minor, preview.currency as string)}>
            {text.use}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

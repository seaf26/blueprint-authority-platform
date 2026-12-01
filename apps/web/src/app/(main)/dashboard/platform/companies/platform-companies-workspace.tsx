"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { formatDate, postJson } from "@/lib/onboarding-client";

export type CompanyRow = {
  company_id: string;
  label: string;
  company_types: string[];
  status: string;
  account_count: number;
  pending_invitation_count: number;
  subscription_status: string;
  subscription_valid_until: string | null;
};

const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";
const TYPES = ["Owner", "Consultant", "Contractor"] as const;

function defaultValidUntil(): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 1);
  return date.toISOString().slice(0, 10);
}

function endOfDayIso(value: string): string {
  return new Date(`${value}T23:59:59`).toISOString();
}

export function PlatformCompaniesWorkspace({ locale, copy, companies }: { locale: DashboardLocale; copy: OnboardingCopy; companies: CompanyRow[] }) {
  const text = copy.platform;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [types, setTypes] = useState<string[]>(["Owner"]);

  function describeFailure(result: Exclude<Awaited<ReturnType<typeof postJson>>, { ok: true }>): string {
    if (result === "csrf-missing") return copy.common.csrfMissing;
    if (result.httpStatus === 401) return copy.common.sessionExpired;
    if (result.httpStatus === 403) return copy.common.denied;
    if (result.code === "EMAIL_IN_USE") return text.create.emailInUse;
    if (result.code === "PERIOD_ALREADY_COVERED") return text.activate.covered;
    if (result.code === "INVALID_PERIOD") return text.activate.invalidPeriod;
    if (result.httpStatus === 422) return copy.common.invalid;
    return copy.common.failed;
  }

  async function createCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setPending(true);
    setMessage(null);
    const result = await postJson("/api/platform/companies", {
      label: String(form.get("label") ?? "").trim(),
      company_types: types,
      first_administrator_email: email,
      first_administrator_label: String(form.get("admin_label") ?? "").trim(),
    });
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ kind: "ok", text: interpolate(text.create.created, { email }) });
      (event.target as HTMLFormElement).reset();
      setTypes(["Owner"]);
      router.refresh();
    } else setMessage({ kind: "error", text: describeFailure(result as never) });
  }

  async function activate(event: React.FormEvent<HTMLFormElement>, companyId: string) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);
    const result = await postJson(`/api/platform/companies/${companyId}/subscription`, { valid_until: endOfDayIso(String(form.get("valid_until"))) });
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      const outcome = (result.data as { outcome?: string } | null)?.outcome;
      setMessage({ kind: "ok", text: outcome === "unchanged" ? text.activate.unchanged : text.activate.activated });
      router.refresh();
    } else setMessage({ kind: "error", text: describeFailure(result as never) });
  }

  return (
    <div className="grid gap-6">
      {message ? (
        <p className="rounded-md border px-3 py-2 text-sm" role={message.kind === "ok" ? "status" : "alert"} aria-live="polite">
          {message.text}
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{text.create.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createCompany} className="grid gap-4">
            <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">
                {text.create.label}
                <input name="label" required maxLength={255} className={fieldClass} />
              </label>
              <div className="grid gap-1.5 text-sm">
                <span>{text.create.types}</span>
                <div className="flex flex-wrap gap-4 pt-2">
                  {TYPES.map((type) => (
                    <label key={type} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={types.includes(type)}
                        onChange={(event) => setTypes((current) => (event.target.checked ? [...current, type] : current.filter((value) => value !== type)))}
                      />
                      {text.types[type]}
                    </label>
                  ))}
                </div>
              </div>
              <label className="grid gap-1.5 text-sm">
                {text.create.adminEmail}
                <input name="email" type="email" required dir="ltr" className={fieldClass} />
              </label>
              <label className="grid gap-1.5 text-sm">
                {text.create.adminLabel}
                <input name="admin_label" required maxLength={255} className={fieldClass} />
              </label>
            </fieldset>
            <div>
              <Button type="submit" disabled={pending || types.length === 0}>
                {pending ? copy.common.saving : text.create.submit}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{text.list.title}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {companies.length === 0 ? (
            <p className="text-muted-foreground text-sm">{text.list.empty}</p>
          ) : (
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b text-start">
                  <th className="py-2 pe-4 text-start font-medium">{text.list.company}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.list.type}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.list.accounts}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.list.pendingInvitations}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.list.subscription}</th>
                  <th className="py-2 text-start font-medium">{text.activate.label}</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((company) => (
                  <tr key={company.company_id} className="border-b align-top">
                    <td className="py-3 pe-4 font-medium">{company.label}</td>
                    <td className="py-3 pe-4">{company.company_types.map((type) => text.types[type as keyof typeof text.types] ?? type).join(", ")}</td>
                    <td className="py-3 pe-4">{company.account_count}</td>
                    <td className="py-3 pe-4">{company.pending_invitation_count}</td>
                    <td className="py-3 pe-4">
                      {text.subscriptionStatus[company.subscription_status as keyof typeof text.subscriptionStatus] ?? company.subscription_status}
                      <div className="text-muted-foreground text-xs">
                        {text.list.validUntil}: {formatDate(company.subscription_valid_until, locale)}
                      </div>
                    </td>
                    <td className="py-3">
                      <form onSubmit={(event) => activate(event, company.company_id)} className="flex flex-wrap items-center gap-2">
                        <input name="valid_until" type="date" required defaultValue={defaultValidUntil()} className="min-h-9 rounded-md border bg-background px-2 text-sm" />
                        <Button type="submit" size="sm" disabled={pending}>
                          {text.activate.submit}
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DashboardLocale, DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type Copy = DashboardLocaleCopy<typeof dashboardMessages.en.workspace.projectList>;

type CreateInput = {
  label: string;
  uiLocale: "en" | "ar" | null;
  timezone: string | null;
  currency: string | null;
  country: string | null;
};

function csrfToken() {
  const entry = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function NewProjectForm({ locale, copy }: { locale: DashboardLocale; copy: Copy }) {
  const draftKey = "project:create";
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveProjectCreateConfirm);
  const [label, setLabel] = useState("");
  const [uiLocale, setUiLocale] = useState<"" | "en" | "ar">("");
  const [timezone, setTimezone] = useState("");
  const [currency, setCurrency] = useState("");
  const [country, setCountry] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: string; label: string } | null>(null);
  const command = useRef<{ input: CreateInput; key: string } | null>(null);
  const countryShapeIsValid = !country.trim() || /^[A-Z]{2}$/.test(country.trim().toUpperCase());
  const countryHasError = !countryShapeIsValid || error === copy.regionalCountryInvalid;
  const currencyShapeIsValid = !currency.trim() || /^[A-Z]{3}$/.test(currency.trim().toUpperCase());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || created) return;
    const normalized = label.trim();
    if (!normalized || normalized.length > 160) {
      setError(copy.projectCreateInvalid);
      return;
    }
    if (!countryShapeIsValid) {
      setError(copy.regionalCountryInvalid);
      return;
    }
    if (!currencyShapeIsValid) {
      setError(copy.regionalCurrencyInvalid);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setError(copy.projectCreateCsrf);
      return;
    }
    const input: CreateInput = {
      label: normalized,
      uiLocale: uiLocale || null,
      timezone: timezone.trim() || null,
      currency: currency.trim().toUpperCase() || null,
      country: country.trim().toUpperCase() || null,
    };
    if (!command.current || JSON.stringify(command.current.input) !== JSON.stringify(input)) command.current = { input, key: crypto.randomUUID() };
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": command.current.key },
        body: JSON.stringify(input),
      });
      const result = await response.json().catch(() => null) as { status?: string; projectId?: string; label?: string } | null;
      if (response.status === 403) setError(copy.projectCreateDenied);
      else if (response.status === 409) {
        command.current = null;
        setError(copy.projectCreateConflict);
      } else if (response.status === 422) setError(result?.status === "invalid-country" ? copy.regionalCountryInvalid : copy.projectCreateInvalid);
      else if (!response.ok || !result?.projectId || !result.label || !["created", "replayed"].includes(result.status ?? "")) setError(copy.projectCreateUnavailable);
      else {
        clearDirty(draftKey);
        setCreated({ id: result.projectId, label: result.label });
      }
    } catch {
      setError(copy.projectCreateUnavailable);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.createProjectTitle}</CardTitle>
        <CardDescription>{copy.createProjectDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {created ? (
          <Alert role="status">
            <AlertTitle>{copy.projectCreated}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{copy.projectCreatedDescription}</p>
              <p className="break-all font-mono text-xs" dir="ltr">{created.id}</p>
              <Button asChild variant="outline" size="sm"><Link href="/dashboard/projects">{copy.yourProjects}</Link></Button>
            </AlertDescription>
          </Alert>
        ) : (
          <form className="grid max-w-xl gap-4" onChange={() => markDirty(draftKey)} onSubmit={submit}>
            {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedProjectCreate}</p> : null}
            <div className="grid gap-2">
              <Label htmlFor="new-project-label">{copy.projectLabel}</Label>
              <Input id="new-project-label" autoComplete="off" maxLength={160} value={label} onChange={(event) => setLabel(event.target.value)} placeholder={copy.projectLabelPlaceholder} required disabled={pending} />
            </div>
            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer text-sm font-medium">{copy.projectCreateRegionalSettings}</summary>
              <div className="mt-4 grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="new-project-locale">{copy.projectCreateLanguage}</Label>
                  <select
                    id="new-project-locale"
                    className="border-input bg-background h-9 rounded-md border px-3 text-sm"
                    value={uiLocale}
                    onChange={(event) => setUiLocale(event.target.value as "" | "en" | "ar")}
                    disabled={pending}
                  >
                    <option value="">{copy.inheritLanguage}</option>
                    <option value="en">{copy.languageEnglish}</option>
                    <option value="ar">{copy.languageArabic}</option>
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="new-project-timezone">{copy.timezone}</Label>
                  <Input id="new-project-timezone" dir="ltr" value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder={copy.regionalTimezoneHint} disabled={pending} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="new-project-country">{copy.country}</Label>
                  <Input id="new-project-country" dir="ltr" maxLength={2} value={country} onChange={(event) => { setCountry(event.target.value.toUpperCase()); if (error === copy.regionalCountryInvalid) setError(""); }} aria-invalid={countryHasError} aria-describedby={countryHasError ? "new-project-country-error" : undefined} placeholder={copy.regionalCountryHint} disabled={pending} />
                  {countryHasError ? <p id="new-project-country-error" className="text-destructive text-sm" role="alert">{copy.regionalCountryInvalid}</p> : null}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="new-project-currency">{copy.currency}</Label>
                  <Input id="new-project-currency" dir="ltr" maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} placeholder={copy.regionalCurrencyHint} aria-invalid={!currencyShapeIsValid} aria-describedby={!currencyShapeIsValid ? "new-project-currency-error" : undefined} disabled={pending} />
                  {!currencyShapeIsValid ? <p id="new-project-currency-error" className="text-destructive text-sm" role="alert">{copy.regionalCurrencyInvalid}</p> : null}
                </div>
                <p className="text-muted-foreground text-sm">{copy.projectCreateRegionalSettingsHint}</p>
              </div>
            </details>
            {error && error !== copy.regionalCountryInvalid ? <p className="text-destructive text-sm" role="alert">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending || !label.trim()}>{pending ? copy.creatingProject : copy.createProject}</Button>
              <Button asChild variant="outline"><Link href="/dashboard/projects">{copy.open}</Link></Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

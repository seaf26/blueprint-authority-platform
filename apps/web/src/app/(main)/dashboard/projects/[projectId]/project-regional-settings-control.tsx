"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { isValidProjectTimeZone } from "@/lib/i18n/project-date-time.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Copy = {
  timezone: string;
  currency: string;
  country: string;
  regionalTimezoneHint: string;
  regionalCurrencyHint: string;
  regionalCountryHint: string;
  saveRegionalSettings: string;
  savingRegionalSettings: string;
  regionalSettingsSaved: string;
  regionalSettingsFailed: string;
  regionalSettingsDenied: string;
  regionalSettingsConflict: string;
  regionalSettingsInvalid: string;
  regionalTimezoneInvalid: string;
  regionalCountryInvalid: string;
  regionalCurrencyInvalid: string;
  regionalSettingsUnsavedChanges: string;
  leaveUnsavedRegionalSettings: string;
};

export function ProjectRegionalSettingsControl({
  projectId,
  settingsVersion,
  timezone,
  currency,
  country,
  copy,
}: {
  projectId: string;
  settingsVersion: number;
  timezone: string | null;
  currency: string | null;
  country: string | null;
  copy: Copy;
}) {
  const router = useRouter();
  const [timezoneValue, setTimezoneValue] = useState(timezone ?? "");
  const [currencyValue, setCurrencyValue] = useState(currency ?? "");
  const [countryValue, setCountryValue] = useState(country ?? "");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedRegionalSettings);
  const draftKey = "project-regional-settings";
  const normalizedTimezone = timezoneValue.trim() || null;
  const normalizedCurrency = currencyValue.trim() || null;
  const normalizedCountry = countryValue.trim().toUpperCase() || null;
  const currencyValid = normalizedCurrency === null || /^[A-Z]{3}$/.test(normalizedCurrency.toUpperCase());
  const countryValid = normalizedCountry === null || /^[A-Z]{2}$/.test(normalizedCountry);
  const timezoneValid = normalizedTimezone === null || isValidProjectTimeZone(normalizedTimezone);

  function updateDraft(nextTimezone: string, nextCurrency: string, nextCountry: string) {
    setTimezoneValue(nextTimezone);
    setCurrencyValue(nextCurrency);
    setCountryValue(nextCountry);
    setMessage("");
    const isSavedValue = (nextTimezone.trim() || null) === timezone
      && (nextCurrency.trim() || null) === currency
      && (nextCountry.trim().toUpperCase() || null) === country;
    if (isSavedValue) clearDirty(draftKey);
    else markDirty(draftKey);
  }

  async function save() {
    if (!timezoneValid) {
      setMessage(copy.regionalTimezoneInvalid);
      return;
    }
    if (!countryValid) {
      setMessage(copy.regionalCountryInvalid);
      return;
    }
    if (!currencyValid) {
      setMessage(copy.regionalCurrencyInvalid);
      return;
    }
    const token = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="))?.slice("blueprint-csrf=".length);
    if (!token) {
      setMessage(copy.regionalSettingsFailed);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/settings/regional`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token) },
        body: JSON.stringify({
          expectedSettingsVersion: settingsVersion,
          timezone: normalizedTimezone,
          currency: normalizedCurrency,
          country: normalizedCountry,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.status === "denied") setMessage(copy.regionalSettingsDenied);
        else if (response.status === 409 || result.status === "conflict") {
          setMessage(copy.regionalSettingsConflict);
          router.refresh();
        } else if (response.status === 422 || result.status === "invalid") setMessage(copy.regionalSettingsInvalid);
        else setMessage(copy.regionalSettingsFailed);
        return;
      }
      clearDirty(draftKey);
      setMessage(copy.regionalSettingsSaved);
      router.refresh();
    } catch {
      setMessage(copy.regionalSettingsFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium" htmlFor="project-country">{copy.country}</label>
        <input
          id="project-country"
          className="border-input bg-background h-9 w-full rounded-md border px-3 text-start text-sm"
          dir="ltr"
          maxLength={2}
          value={countryValue}
          onChange={(event) => updateDraft(timezoneValue, currencyValue, event.target.value.toUpperCase())}
          aria-invalid={!countryValid}
          aria-describedby={!countryValid ? "project-country-error" : undefined}
          disabled={saving}
          placeholder={copy.regionalCountryHint}
        />
        {!countryValid ? <p id="project-country-error" className="text-destructive text-sm" role="alert">{copy.regionalCountryInvalid}</p> : null}
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium" htmlFor="project-timezone">{copy.timezone}</label>
        <input
          id="project-timezone"
          className="border-input bg-background h-9 w-full rounded-md border px-3 text-start text-sm"
          dir="ltr"
          value={timezoneValue}
          onChange={(event) => {
            updateDraft(event.target.value, currencyValue, countryValue);
          }}
          aria-invalid={!timezoneValid}
          aria-describedby={!timezoneValid ? "project-timezone-error" : undefined}
          disabled={saving}
          placeholder={copy.regionalTimezoneHint}
        />
        {!timezoneValid ? <p id="project-timezone-error" className="text-destructive text-sm" role="alert">{copy.regionalTimezoneInvalid}</p> : null}
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium" htmlFor="project-currency">{copy.currency}</label>
        <input
          id="project-currency"
          className="border-input bg-background h-9 w-full rounded-md border px-3 text-start text-sm"
          dir="ltr"
          maxLength={3}
          value={currencyValue}
          onChange={(event) => updateDraft(timezoneValue, event.target.value.toUpperCase(), countryValue)}
          disabled={saving}
          placeholder={copy.regionalCurrencyHint}
          aria-invalid={!currencyValid}
          aria-describedby={!currencyValid ? "project-currency-error" : undefined}
        />
        {!currencyValid ? <p id="project-currency-error" className="text-destructive text-sm" role="alert">{copy.regionalCurrencyInvalid}</p> : null}
      </div>
      {hasUnsavedChanges ? <p role="status" aria-live="polite" className="text-muted-foreground text-sm">{copy.regionalSettingsUnsavedChanges}</p> : null}
      <Button type="button" size="sm" className="self-start" onClick={save} disabled={saving || !timezoneValid || !countryValid || !currencyValid || (normalizedTimezone === timezone && normalizedCurrency === currency && normalizedCountry === country)}>
        {saving ? copy.savingRegionalSettings : copy.saveRegionalSettings}
      </Button>
      {message ? <p role="status" aria-live="polite" className="text-muted-foreground text-sm">{message}</p> : null}
    </div>
  );
}

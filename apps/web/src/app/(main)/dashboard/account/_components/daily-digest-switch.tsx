"use client";

import { useState } from "react";

import { Switch } from "@/components/ui/switch";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import { type DailyDigestPreference, parseDailyDigestPreference } from "./daily-digest.mjs";

/** The person's own daily digest switch; off until they turn it on (owner decision 2026-12-06). */
export function DailyDigestSwitch({ locale, initial }: { locale: DashboardLocale; initial: DailyDigestPreference }) {
  const copy = dashboardMessages[locale].accountSettings;
  const [preference, setPreference] = useState(initial);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<"" | "on" | "off" | "conflict" | "failed">("");

  async function change(enabled: boolean) {
    const token = csrfToken();
    if (!token) {
      setMessage("failed");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/account/daily-digest", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
        body: JSON.stringify({ enabled, expected_record_version: preference.version }),
      });
      if (response.status === 409) {
        setMessage("conflict");
        return;
      }
      const body = response.ok ? await response.json().catch(() => null) : null;
      const saved = parseDailyDigestPreference(body?.data);
      if (!saved) {
        setMessage("failed");
        return;
      }
      setPreference(saved);
      setMessage(saved.enabled ? "on" : "off");
    } catch {
      setMessage("failed");
    } finally {
      setPending(false);
    }
  }

  const text = {
    on: copy.dailyDigestOn,
    off: copy.dailyDigestOff,
    conflict: copy.dailyDigestConflict,
    failed: copy.dailyDigestFailed,
  };

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex items-center gap-3">
        <label htmlFor="daily-digest-switch" className="text-sm">
          {preference.enabled ? copy.dailyDigestStateOn : copy.dailyDigestStateOff}
        </label>
        <Switch
          id="daily-digest-switch"
          checked={preference.enabled}
          disabled={pending || (!preference.emailOnFile && !preference.enabled)}
          onCheckedChange={(checked) => void change(checked === true)}
        />
      </div>
      {message ? (
        <p className="text-muted-foreground text-xs" role="status" aria-live="polite">
          {text[message]}
        </p>
      ) : null}
    </div>
  );
}

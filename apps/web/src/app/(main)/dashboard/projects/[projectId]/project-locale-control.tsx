"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Copy = {
  projectLocale: string;
  inheritLanguage: string;
  languageEnglish: string;
  languageArabic: string;
  saveProjectLocale: string;
  savingProjectLocale: string;
  projectLocaleSaved: string;
  projectLocaleFailed: string;
  projectLocaleDenied: string;
  projectLocaleConflict: string;
  projectLocaleUnsavedChanges: string;
  leaveUnsavedProjectLocale: string;
};

export function ProjectLocaleControl({
  projectId,
  settingsVersion,
  locale,
  copy,
}: {
  projectId: string;
  settingsVersion: number;
  locale: "en" | "ar" | null;
  copy: Copy;
}) {
  const router = useRouter();
  const [value, setValue] = useState(locale ?? "");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedProjectLocale);
  const draftKey = "project-locale";

  function updateValue(nextValue: string) {
    setValue(nextValue);
    setMessage("");
    if (nextValue === (locale ?? "")) clearDirty(draftKey);
    else markDirty(draftKey);
  }

  async function save() {
    const token = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="))?.slice("blueprint-csrf=".length);
    if (!token) {
      setMessage(copy.projectLocaleFailed);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/settings/locale`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token) },
        body: JSON.stringify({ expectedSettingsVersion: settingsVersion, uiLocale: value || null }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.status === "denied") setMessage(copy.projectLocaleDenied);
        else if (response.status === 409 || result.status === "conflict") {
          setMessage(copy.projectLocaleConflict);
          router.refresh();
        } else setMessage(copy.projectLocaleFailed);
        return;
      }
      clearDirty(draftKey);
      setMessage(copy.projectLocaleSaved);
      router.refresh();
    } catch {
      setMessage(copy.projectLocaleFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-medium" htmlFor="project-ui-locale">{copy.projectLocale}</label>
      <div className="flex flex-col items-start gap-3">
        <select
          id="project-ui-locale"
          className="border-input bg-background h-9 w-full min-w-0 rounded-md border px-3 text-sm"
          value={value}
          onChange={(event) => updateValue(event.target.value)}
          disabled={saving}
        >
          <option value="">{copy.inheritLanguage}</option>
          <option value="en">{copy.languageEnglish}</option>
          <option value="ar">{copy.languageArabic}</option>
        </select>
        <Button type="button" size="sm" onClick={save} disabled={saving || value === (locale ?? "")}>
          {saving ? copy.savingProjectLocale : copy.saveProjectLocale}
        </Button>
      </div>
      {hasUnsavedChanges ? <p role="status" aria-live="polite" className="text-muted-foreground text-sm">{copy.projectLocaleUnsavedChanges}</p> : null}
      {message ? <p role="status" aria-live="polite" className="text-muted-foreground text-sm">{message}</p> : null}
    </div>
  );
}

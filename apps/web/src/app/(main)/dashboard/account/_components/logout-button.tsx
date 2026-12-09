"use client";

import { useState } from "react";

import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { clearAllDrafts } from "@/lib/form-drafts/form-drafts.client";
import { wipeOfflineData } from "@/lib/offline/idb-store.mjs";

type LogoutButtonProps = {
  label: string;
  pendingLabel: string;
  errorLabel: string;
  missingCsrfLabel: string;
};

function csrfCookieValue() {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function LogoutButton({ label, pendingLabel, errorLabel, missingCsrfLabel }: LogoutButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    if (pending) return;
    const csrfToken = csrfCookieValue();
    if (!csrfToken) {
      setError(missingCsrfLabel);
      return;
    }

    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrfToken },
      });
      if (!response.ok) {
        setError(errorLabel);
        setPending(false);
        return;
      }
      // Owner request 9 Dec 2026: half-filled form drafts are cleared on sign-out too.
      clearAllDrafts();
      // Spec 347 (owner decision 9 Dec 2026): signing out wipes everything kept on this phone for offline use.
      await wipeOfflineData();
      window.location.assign("/auth/v2/login");
    } catch {
      setError(errorLabel);
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <Button disabled={pending} onClick={signOut} type="button" variant="destructive">
        <LogOut aria-hidden="true" />
        {pending ? pendingLabel : label}
      </Button>
      {error ? (
        <p className="max-w-xs text-start text-destructive text-xs sm:text-end" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

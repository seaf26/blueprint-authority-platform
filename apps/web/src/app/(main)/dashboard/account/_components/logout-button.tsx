"use client";

import { useState } from "react";

import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { clearKeptAskChats } from "@/lib/ai/ask-history";
import { clearAllDrafts } from "@/lib/form-drafts/form-drafts.client";
import { wipeOfflineData } from "@/lib/offline/idb-store.mjs";

type LogoutButtonProps = {
  /** A small button for the top bar of every page; errors show beside it. */
  compact?: boolean;
  /** A menu row for the bottom of the side menu, under Account settings. */
  sidebar?: boolean;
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

export function LogoutButton({
  compact = false,
  sidebar = false,
  label,
  pendingLabel,
  errorLabel,
  missingCsrfLabel,
}: LogoutButtonProps) {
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
      // Owner request 13 Dec 2026: "Ask your project" chats are kept on this device until sign-out.
      clearKeptAskChats();
      // Spec 347 (owner decision 9 Dec 2026): signing out wipes everything kept on this phone for offline use.
      await wipeOfflineData();
      window.location.assign("/auth/v2/login");
    } catch {
      setError(errorLabel);
      setPending(false);
    }
  }

  if (sidebar) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton aria-label={pending ? pendingLabel : label} disabled={pending} onClick={signOut} tooltip={label}>
            <LogOut aria-hidden="true" />
            <span>{pending ? pendingLabel : label}</span>
          </SidebarMenuButton>
          {error ? (
            <p className="text-destructive px-2 pt-1 text-xs" role="alert">
              {error}
            </p>
          ) : null}
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        {error ? (
          <p className="hidden max-w-48 text-destructive text-xs md:block" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          aria-label={pending ? pendingLabel : label}
          disabled={pending}
          onClick={signOut}
          size="sm"
          title={error ?? label}
          type="button"
          variant="ghost"
        >
          <LogOut aria-hidden="true" />
          <span className="hidden md:inline">{pending ? pendingLabel : label}</span>
        </Button>
      </div>
    );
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

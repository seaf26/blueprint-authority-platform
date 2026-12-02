"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type Copy = (typeof dashboardMessages)[DashboardLocale]["tenderOpeningWorkspace"]["actions"];

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function TenderOpeningActions({
  tenderId,
  locale,
  copy,
}: {
  tenderId: string;
  locale: DashboardLocale;
  copy: Copy;
}) {
  const commandId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function checkIn() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.csrf);
      return;
    }
    commandId.current ??= crypto.randomUUID();
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/opening/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId.current },
        body: JSON.stringify({ commandId: commandId.current }),
      });
      if (response.status === 201 || response.status === 200) {
        commandId.current = null;
        setMessage(copy.recorded);
        window.location.reload();
      } else if (response.status === 422) {
        commandId.current = null;
        setMessage(copy.tooEarly);
      } else if (response.status === 403) {
        commandId.current = null;
        setMessage(copy.denied);
      } else if (response.status === 409) {
        commandId.current = null;
        setMessage(copy.duplicate);
      } else {
        setMessage(copy.unavailable);
      }
    } catch {
      setMessage(copy.network);
    } finally {
      setPending(false);
    }
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-2">
      <Button type="button" disabled={pending} onClick={checkIn}>
        {pending ? copy.recording : copy.checkIn}
      </Button>
      {message ? <p aria-live="polite" className="text-muted-foreground text-sm" role="status">{message}</p> : null}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderOpeningActions({ tenderId }: { tenderId: string }) {
  const commandId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function checkIn() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore your secure session.");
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
        setMessage("Your check-in was recorded. Refreshing the current attendee list…");
        window.location.reload();
      } else if (response.status === 422) {
        commandId.current = null;
        setMessage("The check-in is not available yet. Confirm the scheduled opening time and refresh.");
      } else if (response.status === 403) {
        commandId.current = null;
        setMessage("Your current account is not appointed to this Tender committee.");
      } else if (response.status === 409) {
        commandId.current = null;
        setMessage("Your check-in is already recorded. Refresh the attendee list.");
      } else {
        setMessage("The check-in could not be saved. Retry with the same command.");
      }
    } catch {
      setMessage("The request could not reach the server. Retry with the same command.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" disabled={pending} onClick={checkIn}>
        {pending ? "Recording…" : "Check in as present"}
      </Button>
      {message ? (
        <p aria-live="polite" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";

type Props = {
  tenderId: string;
  businessVersion: number;
  recordVersion: number;
  locale: DashboardLocale;
  canRegister: boolean;
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function RegisterInterestButton({ tenderId, businessVersion, recordVersion, locale, canRegister }: Props) {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const idempotencyKey = useRef<string | null>(null);
  const copy = dashboardMessages[locale].opportunities;

  function register() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.registerFailed);
      return;
    }
    idempotencyKey.current ??= crypto.randomUUID();
    startTransition(async () => {
      try {
        const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/register`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": idempotencyKey.current ?? crypto.randomUUID(),
          },
          body: JSON.stringify({ expected_concurrency_version: recordVersion, business_version: businessVersion }),
        });
        if (response.status === 202) {
          idempotencyKey.current = null;
          setMessage(copy.registerSuccess);
          router.refresh();
          return;
        }
        if (response.status === 403) {
          idempotencyKey.current = null;
          setMessage(copy.registerDenied);
        } else if (response.status === 409 || response.status === 422) {
          idempotencyKey.current = null;
          setMessage(copy.registerConflict);
          router.refresh();
        } else {
          setMessage(copy.registerFailed);
        }
      } catch {
        setMessage(copy.registerFailed);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={register} disabled={!canRegister || pending}>
        {pending ? copy.registering : copy.register}
      </Button>
      <p aria-live="polite" className="text-muted-foreground text-sm" role={message ? "status" : undefined}>
        {message || (!canRegister ? copy.needsAuthority : "")}
      </p>
    </div>
  );
}

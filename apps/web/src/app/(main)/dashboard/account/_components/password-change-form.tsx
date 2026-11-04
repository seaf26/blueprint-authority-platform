"use client";

import { type FormEvent, useState } from "react";

import { KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PasswordChangeCopy = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  passwordRequirements: string;
  changePassword: string;
  changingPassword: string;
  passwordChanged: string;
  passwordMismatch: string;
  currentPasswordInvalid: string;
  newPasswordInvalid: string;
  passwordChangeUnavailable: string;
  passwordChangeMissingCsrf: string;
  passwordSessionExpired: string;
  signInAgain: string;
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

export function PasswordChangeForm({ copy }: { copy: PasswordChangeCopy }) {
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || changed) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");

    if (newPassword !== confirmPassword) {
      setError(copy.passwordMismatch);
      return;
    }

    const csrfToken = csrfCookieValue();
    if (!csrfToken) {
      setError(copy.passwordChangeMissingCsrf);
      return;
    }

    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });

      if (response.ok) {
        setChanged(true);
        form.reset();
        return;
      }

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (result?.error === "current_password_invalid") setError(copy.currentPasswordInvalid);
      else if (result?.error === "password_invalid") setError(copy.newPasswordInvalid);
      else if (result?.error === "csrf_failed") setError(copy.passwordChangeMissingCsrf);
      else if (result?.error === "unauthenticated") {
        setSessionExpired(true);
        setError(copy.passwordSessionExpired);
      } else setError(copy.passwordChangeUnavailable);
    } catch {
      setError(copy.passwordChangeUnavailable);
    } finally {
      setPending(false);
    }
  }

  if (changed) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" role="status">
        <p className="text-foreground text-sm">{copy.passwordChanged}</p>
        <Button asChild variant="outline">
          <a href="/auth/v2/login">{copy.signInAgain}</a>
        </Button>
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="current-password">{copy.currentPassword}</Label>
          <Input
            autoComplete="current-password"
            dir="ltr"
            id="current-password"
            maxLength={256}
            name="currentPassword"
            required
            spellCheck={false}
            type="password"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="new-password">{copy.newPassword}</Label>
          <Input
            autoComplete="new-password"
            dir="ltr"
            id="new-password"
            maxLength={256}
            minLength={12}
            name="newPassword"
            required
            spellCheck={false}
            type="password"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="confirm-password">{copy.confirmPassword}</Label>
          <Input
            autoComplete="new-password"
            dir="ltr"
            id="confirm-password"
            maxLength={256}
            minLength={12}
            name="confirmPassword"
            required
            spellCheck={false}
            type="password"
          />
        </div>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm">{copy.passwordRequirements}</p>
        <Button disabled={pending} type="submit">
          <KeyRound aria-hidden="true" />
          {pending ? copy.changingPassword : copy.changePassword}
        </Button>
      </div>
      {error ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="alert">
          <p className="text-destructive text-sm">{error}</p>
          {sessionExpired ? (
            <a className="text-sm underline underline-offset-4" href="/auth/v2/login">
              {copy.signInAgain}
            </a>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

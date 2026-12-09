"use client";

import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

function csrfToken() {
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

export function PasswordChangeForm({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].accountSettings;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || changed) return;
    const csrf = csrfToken();
    if (!csrf) {
      setError(copy.passwordMissingCsrf);
      return;
    }
    if (newPassword.length < 12 || newPassword !== confirmation || newPassword === currentPassword) {
      setError(
        newPassword.length < 12
          ? copy.passwordTooShort
          : newPassword !== confirmation
            ? copy.passwordMismatch
            : copy.passwordMustDiffer,
      );
      return;
    }

    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          current_password: currentPassword,
          password: newPassword,
          password_confirmation: confirmation,
        }),
      });
      if (response.status === 204) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmation("");
        setChanged(true);
        return;
      }
      const messages: Record<number, string> = {
        401: copy.passwordUnauthenticated,
        403: copy.passwordMissingCsrf,
        422: copy.passwordRejected,
        429: copy.passwordRateLimited,
        502: copy.passwordUnavailable,
      };
      setError(messages[response.status] ?? copy.passwordUnavailable);
    } catch {
      setError(copy.passwordUnavailable);
    } finally {
      setPending(false);
    }
  }

  const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

  if (changed) {
    return (
      <div className="space-y-3" role="status">
        <p className="text-sm">{copy.passwordChanged}</p>
        <Button asChild>
          <a href="/auth/v2/login">{copy.passwordSignInAgain}</a>
        </Button>
      </div>
    );
  }

  return (
    <form aria-busy={pending} className="max-w-xl space-y-4" onSubmit={submit}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="current-password">
          {copy.currentPassword}
        </label>
        <input
          autoComplete="current-password"
          className={fieldClass}
          id="current-password"
          maxLength={256}
          name="current_password"
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
          type="password"
          value={currentPassword}
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="new-password">
          {copy.newPassword}
        </label>
        <input
          aria-describedby="new-password-help"
          autoComplete="new-password"
          className={fieldClass}
          id="new-password"
          maxLength={256}
          minLength={12}
          name="password"
          onChange={(event) => setNewPassword(event.target.value)}
          required
          type="password"
          value={newPassword}
        />
        <p className="text-muted-foreground text-xs" id="new-password-help">
          {copy.passwordLengthHelp}
        </p>
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="confirm-password">
          {copy.confirmPassword}
        </label>
        <input
          aria-describedby="confirm-password-help"
          autoComplete="new-password"
          className={fieldClass}
          id="confirm-password"
          maxLength={256}
          minLength={12}
          name="password_confirmation"
          onChange={(event) => setConfirmation(event.target.value)}
          required
          type="password"
          value={confirmation}
        />
        <p className="text-muted-foreground text-xs" id="confirm-password-help">
          {copy.passwordConfirmationHelp}
        </p>
      </div>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {pending ? (
        <p className="text-muted-foreground text-sm" role="status">
          {copy.passwordSubmitting}
        </p>
      ) : null}
      <Button disabled={pending} type="submit">
        {pending ? copy.passwordSubmitting : copy.passwordSubmit}
      </Button>
    </form>
  );
}

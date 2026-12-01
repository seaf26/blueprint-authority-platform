"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";

type Mode = "set-password" | "forgot-password" | "reset-password";

const ENDPOINT: Record<Mode, string> = {
  "set-password": "/api/onboarding/accept",
  "forgot-password": "/api/onboarding/forgot-password",
  "reset-password": "/api/onboarding/reset-password",
};

const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

/** Public, token-proved steps: accept an invitation, request a reset, set a new password. */
export function OnboardingForm({ mode, copy, token, email }: { mode: Mode; copy: OnboardingCopy; token?: string; email?: string }) {
  const page = copy.publicPages;
  const text = mode === "set-password" ? page.setPassword : mode === "reset-password" ? page.reset : page.forgot;
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  const missingLink = (mode === "set-password" && !token) || (mode === "reset-password" && (!token || !email));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || done) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    let payload: Record<string, string>;
    if (mode === "forgot-password") {
      payload = { email: String(form.get("email") ?? "").trim() };
    } else {
      if (password !== String(form.get("confirm") ?? "")) return setMessage(page.mismatch);
      if (password.length < 12 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return setMessage(page.weak);
      payload = mode === "set-password" ? { token: token ?? "", password } : { email: email ?? "", token: token ?? "", password };
    }
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(ENDPOINT[mode], {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as { code?: string };
      if (response.ok) {
        setDone(true);
        setMessage(mode === "set-password" ? page.setPassword.success : mode === "reset-password" ? page.reset.success : page.forgot.sent);
      } else if (response.status === 429) setMessage(copy.common.tooManyAttempts);
      else if (mode === "set-password" && response.status === 410) setMessage(page.setPassword.expired);
      else if (mode === "set-password" && response.status === 409) setMessage(page.setPassword.emailInUse);
      else if (mode === "set-password" && response.status === 404) setMessage(page.setPassword.invalid);
      else if (mode === "reset-password" && response.status === 422 && result.code === "RESET_INVALID") setMessage(page.reset.invalid);
      else if (response.status === 422) setMessage(mode === "set-password" ? page.weak : copy.common.invalid);
      else setMessage(copy.common.unavailable);
    } catch {
      setMessage(copy.common.unavailable);
    } finally {
      setPending(false);
    }
  }

  const missing = mode === "set-password" ? page.setPassword.missingToken : page.reset.missing;
  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-medium">{text.title}</h1>
        <p className="text-muted-foreground text-sm">{text.description}</p>
      </div>
      {missingLink ? (
        <p className="text-sm" role="alert">
          {missing}
        </p>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <fieldset disabled={pending || done} className="contents">
            {mode === "forgot-password" ? (
              <label className="grid gap-1.5 text-sm">
                {page.forgot.emailLabel}
                <input name="email" type="email" required autoComplete="email" dir="ltr" className={fieldClass} />
              </label>
            ) : (
              <>
                <label className="grid gap-1.5 text-sm">
                  {page.passwordLabel}
                  <input name="password" type="password" required minLength={12} autoComplete="new-password" dir="ltr" className={fieldClass} />
                </label>
                <label className="grid gap-1.5 text-sm">
                  {page.confirmLabel}
                  <input name="confirm" type="password" required minLength={12} autoComplete="new-password" dir="ltr" className={fieldClass} />
                </label>
                <p className="text-muted-foreground text-xs">{page.passwordHint}</p>
              </>
            )}
          </fieldset>
          {message ? (
            <p className="text-sm" role={done ? "status" : "alert"} aria-live="polite">
              {message}
            </p>
          ) : null}
          {done ? null : (
            <Button type="submit" disabled={pending}>
              {pending ? copy.common.saving : text.submit}
            </Button>
          )}
        </form>
      )}
      <p className="text-center text-sm">
        <Link href="/auth/v2/login" className="underline underline-offset-4">
          {page.backToLogin}
        </Link>
      </p>
    </div>
  );
}

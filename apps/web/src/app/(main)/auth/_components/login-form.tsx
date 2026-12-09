"use client";

import { type FormEvent, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitLoginCredentials } from "@/lib/auth/login-flow.mjs";

type LoginFormCopy = {
  email: string;
  password: string;
  submitting: string;
  submit: string;
  sessionNotice: string;
  credentialsRejected: string;
  unavailable: string;
  codeTitle: string;
  codeDescription: string;
  codeLabel: string;
  codeSubmit: string;
  codeWrong: string;
  codeResend: string;
  codeResendIn: string;
  codeRateLimited: string;
  codeSent: string;
  codeBack: string;
};

type Challenge = { id: string; resendAt: number };

export function LoginForm({ copy }: { copy: LoginFormCopy }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!challenge) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  function failure(reason: string, retryAfter?: number): string {
    if (reason === "credentials") return copy.credentialsRejected;
    if (reason === "code") return copy.codeWrong;
    if (reason === "rate-limited")
      return copy.codeRateLimited.replace("{minutes}", String(Math.max(1, Math.ceil((retryAfter ?? 60) / 60))));
    return copy.unavailable;
  }

  function backToPassword() {
    setChallenge(null);
    setCode("");
    setPassword("");
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setNotice(null);

    const result = await submitLoginCredentials(
      fetch,
      email.trim(),
      password,
      challenge ? { challengeId: challenge.id, code: code.trim() } : undefined,
    );
    setIsSubmitting(false);

    if (result.ok) {
      setPassword("");
      window.location.assign("/dashboard");
      return;
    }
    if (result.reason === "code-needed") {
      setNow(Date.now());
      setChallenge({ id: result.challengeId, resendAt: Date.now() + result.resendAfterSeconds * 1000 });
      setCode("");
      return;
    }
    if (!challenge) setPassword("");
    setError(failure(result.reason, "retryAfter" in result ? result.retryAfter : undefined));
  }

  async function resend() {
    setIsSubmitting(true);
    setError(null);
    setNotice(null);
    const result = await submitLoginCredentials(fetch, email.trim(), password);
    setIsSubmitting(false);
    if (result.ok === false && result.reason === "code-needed") {
      setChallenge({ id: result.challengeId, resendAt: Date.now() + result.resendAfterSeconds * 1000 });
      setNow(Date.now());
      setCode("");
      setNotice(copy.codeSent);
      return;
    }
    setError(
      failure(result.ok ? "unavailable" : result.reason, "retryAfter" in result ? result.retryAfter : undefined),
    );
  }

  if (challenge) {
    const wait = Math.max(0, Math.ceil((challenge.resendAt - now) / 1000));
    return (
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="space-y-1 text-center">
          <h2 className="text-lg font-medium">{copy.codeTitle}</h2>
          <p className="text-muted-foreground text-sm">{copy.codeDescription}</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="code">{copy.codeLabel}</Label>
          <Input
            autoComplete="one-time-code"
            autoFocus
            className="text-center font-mono text-lg tracking-[0.4em]"
            dir="ltr"
            id="code"
            inputMode="numeric"
            maxLength={6}
            name="code"
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            pattern="[0-9]{6}"
            required
            value={code}
          />
        </div>
        {error ? (
          <p aria-live="polite" className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p aria-live="polite" className="text-muted-foreground text-sm" role="status">
            {notice}
          </p>
        ) : null}
        <Button className="w-full" disabled={isSubmitting || code.length !== 6} type="submit">
          {isSubmitting ? copy.submitting : copy.codeSubmit}
        </Button>
        <Button className="w-full" disabled={isSubmitting || wait > 0} onClick={resend} type="button" variant="outline">
          {wait > 0 ? copy.codeResendIn.replace("{seconds}", String(wait)) : copy.codeResend}
        </Button>
        <Button className="w-full" disabled={isSubmitting} onClick={backToPassword} type="button" variant="ghost">
          {copy.codeBack}
        </Button>
      </form>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{copy.email}</Label>
        <Input
          autoComplete="username"
          id="email"
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{copy.password}</Label>
        <Input
          autoComplete="current-password"
          id="password"
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </div>
      {error ? (
        <p aria-live="polite" className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <Button className="w-full" disabled={isSubmitting} type="submit">
        {isSubmitting ? copy.submitting : copy.submit}
      </Button>
      <p className="text-muted-foreground text-center text-xs">{copy.sessionNotice}</p>
    </form>
  );
}

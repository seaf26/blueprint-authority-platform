"use client";

import { type FormEvent, useState } from "react";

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
};

export function LoginForm({ copy }: { copy: LoginFormCopy }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const result = await submitLoginCredentials(fetch, email.trim(), password);
    setPassword("");
    setIsSubmitting(false);

    if (!result.ok) {
      setError(result.reason === "credentials" ? copy.credentialsRejected : copy.unavailable);
      return;
    }

    window.location.assign("/dashboard/projects");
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
      <p className="text-muted-foreground text-center text-xs">
        {copy.sessionNotice}
      </p>
    </form>
  );
}

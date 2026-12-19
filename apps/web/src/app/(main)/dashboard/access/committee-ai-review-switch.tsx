"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { csrfToken } from "@/lib/onboarding-client";

/** What committee members may do beyond the lines every member sees. The API checks who may change it. */
export function CommitteeAiReviewSwitch({ locale, initial }: { locale: DashboardLocale; initial: boolean }) {
  const copy = onboardingMessages[locale].giveRole.committee;
  const [enabled, setEnabled] = useState(initial);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<boolean | null>(null);

  async function change(next: boolean) {
    const csrf = csrfToken();
    if (!csrf) return setFailed(true);
    setPending(true);
    setFailed(null);
    try {
      const response = await fetch("/api/company/committee-ai-review", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ enabled: next }),
      });
      if (response.ok) setEnabled(next);
      setFailed(!response.ok);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex items-center gap-3">
          <Switch id="committee-ai-review" checked={enabled} disabled={pending} onCheckedChange={change} />
          <Label htmlFor="committee-ai-review">{copy.aiReview}</Label>
        </div>
        {failed === null ? null : (
          <p className="text-muted-foreground text-sm" role={failed ? "alert" : "status"}>
            {failed ? copy.failed : copy.saved}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

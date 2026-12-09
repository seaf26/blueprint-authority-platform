"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import type { TwoStepStatus } from "./two-step.mjs";
import { parseTwoStepStatus, twoStepForced } from "./two-step.mjs";

type Notice = "" | "saved" | "failed" | "wrong" | "limited";

async function call(url: string, method: "PUT" | "POST", body?: unknown): Promise<{ status: number; data: unknown }> {
  const token = csrfToken();
  if (!token) return { status: 0, data: null };
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    return { status: response.status, data: json };
  } catch {
    return { status: 0, data: null };
  }
}

/** Spec 349: the person's own two-step switch (off needs an emailed code) and, for a billing administrator, the company requirement. */
export function TwoStepSettings({ locale, initial }: { locale: DashboardLocale; initial: TwoStepStatus }) {
  const copy = dashboardMessages[locale].accountSettings;
  const [status, setStatus] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice>("");
  const [asking, setAsking] = useState<{ challengeId: string } | null>(null);
  const [code, setCode] = useState("");
  const forced = twoStepForced(status);

  function take(result: { status: number; data: unknown }): boolean {
    const next = parseTwoStepStatus((result.data as { data?: unknown } | null)?.data);
    if (result.status === 200 && next) {
      setStatus(next);
      setNotice("saved");
      return true;
    }
    const failed = (result.data as { code?: string } | null)?.code;
    setNotice(result.status === 429 ? "limited" : failed === "TWO_STEP_CODE_INVALID" ? "wrong" : "failed");
    return false;
  }

  async function togglePersonal(on: boolean) {
    setPending(true);
    setNotice("");
    if (on) {
      take(await call("/api/account/two-step", "PUT", { enabled: true }));
    } else {
      const sent = await call("/api/account/two-step/code", "POST");
      const challengeId = (sent.data as { data?: { challengeId?: string } } | null)?.data?.challengeId;
      if (sent.status === 200 && challengeId) setAsking({ challengeId });
      else setNotice(sent.status === 429 ? "limited" : "failed");
    }
    setPending(false);
  }

  async function confirmOff() {
    if (!asking) return;
    setPending(true);
    setNotice("");
    if (take(await call("/api/account/two-step", "PUT", { enabled: false, challengeId: asking.challengeId, code }))) {
      setAsking(null);
      setCode("");
    }
    setPending(false);
  }

  async function toggleCompany(required: boolean) {
    setPending(true);
    setNotice("");
    take(await call("/api/account/two-step/company", "PUT", { required }));
    setPending(false);
  }

  const text = {
    saved: copy.twoStepSaved,
    failed: copy.twoStepFailed,
    wrong: copy.twoStepCodeWrong,
    limited: copy.twoStepRateLimited,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl space-y-1">
          <h2 className="text-sm font-medium">{copy.twoStepTitle}</h2>
          <p className="text-muted-foreground text-sm">{copy.twoStepDescription}</p>
          {status.requiredByCompany ? (
            <p className="text-muted-foreground text-xs">{copy.twoStepForcedCompany}</p>
          ) : null}
          {status.requiredAsPlatform ? (
            <p className="text-muted-foreground text-xs">{copy.twoStepForcedPlatform}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <label htmlFor="two-step-switch" className="text-sm">
            {status.enabled || forced ? copy.twoStepOn : copy.twoStepOff}
          </label>
          <Switch
            id="two-step-switch"
            checked={status.enabled || forced}
            disabled={pending || forced || asking !== null}
            onCheckedChange={(checked) => void togglePersonal(checked === true)}
          />
        </div>
      </div>

      {asking ? (
        <div className="space-y-3 rounded-md border p-3">
          <h3 className="text-sm font-medium">{copy.twoStepOffTitle}</h3>
          <p className="text-muted-foreground text-sm">{copy.twoStepOffDescription}</p>
          <div className="flex flex-col gap-2">
            <Label htmlFor="two-step-off-code">{copy.twoStepCodeLabel}</Label>
            <Input
              autoComplete="one-time-code"
              className="max-w-40 text-center font-mono tracking-[0.3em]"
              dir="ltr"
              id="two-step-off-code"
              inputMode="numeric"
              maxLength={6}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              value={code}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending || code.length !== 6} onClick={() => void confirmOff()} type="button">
              {copy.twoStepConfirmOff}
            </Button>
            <Button
              disabled={pending}
              onClick={() => {
                setAsking(null);
                setCode("");
                setNotice("");
              }}
              type="button"
              variant="outline"
            >
              {copy.twoStepCancel}
            </Button>
          </div>
        </div>
      ) : null}

      {status.canManageCompany ? (
        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl space-y-1">
            <h2 className="text-sm font-medium">{copy.twoStepCompanyTitle}</h2>
            <p className="text-muted-foreground text-sm">{copy.twoStepCompanyDescription}</p>
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor="two-step-company-switch" className="text-sm">
              {status.companyRequired ? copy.twoStepOn : copy.twoStepOff}
            </label>
            <Switch
              id="two-step-company-switch"
              checked={status.companyRequired}
              disabled={pending}
              onCheckedChange={(checked) => void toggleCompany(checked === true)}
            />
          </div>
        </div>
      ) : null}

      {notice ? (
        <p aria-live="polite" className="text-muted-foreground text-xs" role="status">
          {text[notice]}
        </p>
      ) : null}
    </div>
  );
}

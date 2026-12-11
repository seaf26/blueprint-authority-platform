"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { formatDate, postJson } from "@/lib/onboarding-client";

export type LetterData = {
  letter_of_award_id: string;
  company_label: string;
  amount_minor: number;
  currency: string;
  state: string;
  awarded_at: string;
  responded_at: string | null;
  response_reason: string | null;
};

/** The awarded company's Contractor Director reads the Letter of Award and accepts or declines it. */
export function LetterOfAwardResponse({ locale, copy, tenderId, letter }: { locale: DashboardLocale; copy: OnboardingCopy; tenderId: string; letter: LetterData }) {
  const text = copy.tenderAward.letter;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const money = `${(letter.amount_minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${letter.currency}`;

  async function respond(event: React.FormEvent<HTMLFormElement>, decision: "accept" | "decline") {
    event.preventDefault();
    if (pending) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (decision === "decline" && reason === "") return setMessage({ ok: false, text: copy.common.invalid });
    setPending(true);
    setMessage(null);
    const result = await postJson(`/api/tenders/${tenderId}/letter-of-award/respond`, decision === "decline" ? { decision, reason } : { decision });
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ ok: true, text: decision === "accept" ? text.accepted : text.declined });
      router.refresh();
    } else if (result === "csrf-missing") setMessage({ ok: false, text: copy.common.csrfMissing });
    else if (!result.ok && result.httpStatus === 409) setMessage({ ok: false, text: text.notOpen });
    else if (!result.ok && result.httpStatus === 403) setMessage({ ok: false, text: copy.common.denied });
    else setMessage({ ok: false, text: copy.common.failed });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{letter.company_label}</CardTitle>
        <CardDescription>{text.statuses[letter.state as keyof typeof text.statuses] ?? letter.state}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{text.amount}</dt>
            <dd className="font-medium">{money}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{text.awardedAt}</dt>
            <dd>{formatDate(letter.awarded_at, locale)}</dd>
          </div>
          {letter.responded_at ? (
            <div>
              <dt className="text-muted-foreground">{text.respondedAt}</dt>
              <dd>{formatDate(letter.responded_at, locale)}</dd>
            </div>
          ) : null}
          {letter.response_reason ? (
            <div>
              <dt className="text-muted-foreground">{letter.state === "declined" ? text.declineReason : text.responseNote}</dt>
              <dd>{letter.response_reason}</dd>
            </div>
          ) : null}
        </dl>
        {message ? (
          <p className="rounded-md border px-3 py-2" role={message.ok ? "status" : "alert"} aria-live="polite">
            {message.text}
          </p>
        ) : null}
        {letter.state === "issued" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <form onSubmit={(event) => respond(event, "accept")}>
              <Button type="submit" disabled={pending}>
                {text.accept}
              </Button>
            </form>
            <form onSubmit={(event) => respond(event, "decline")} className="grid gap-2">
              <label className="grid gap-1.5">
                {text.declineReason}
                <textarea name="reason" maxLength={2000} className="min-h-20 w-full rounded-md border bg-background px-3 py-2" />
              </label>
              <div>
                <Button type="submit" variant="outline" disabled={pending}>
                  {text.decline}
                </Button>
              </div>
            </form>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

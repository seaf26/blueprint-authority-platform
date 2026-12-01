import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { type LetterData, LetterOfAwardResponse } from "./letter-of-award-response";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].tenderAward.letter.title} | Blueprint Authority` };
}

export default async function LetterOfAwardPage({ params }: { params: Promise<{ tenderId: string }> }) {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = onboardingMessages[locale];
  const text = copy.tenderAward.letter;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/letter-of-award`);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{text.title}</h1>
        <p className="max-w-3xl text-muted-foreground text-sm">{text.description}</p>
      </header>
      {result.status === "ok" ? (
        <LetterOfAwardResponse locale={locale} copy={copy} tenderId={tenderId} letter={result.data as LetterData} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{result.status === "failed" && result.httpStatus === 403 ? text.denied : text.empty}</CardTitle>
            <CardDescription>{result.status === "unavailable" ? copy.common.unavailable : ""}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </main>
  );
}

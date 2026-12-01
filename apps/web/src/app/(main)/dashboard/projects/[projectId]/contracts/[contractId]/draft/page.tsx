import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { ContractDraftWorkspace, type DraftData } from "./contract-draft-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].contractDraft.title} | Blueprint Authority` };
}

export default async function ContractDraftPage({ params }: { params: Promise<{ projectId: string; contractId: string }> }) {
  const [{ projectId, contractId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = await projectDashboardLocale(handle, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = onboardingMessages[locale];
  const text = copy.contractDraft;

  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${encodeURIComponent(contractId)}/draft`);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{text.title}</h1>
        <p className="max-w-3xl text-muted-foreground text-sm">{text.description}</p>
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{text.back}</Link>
        </Button>
      </header>
      {result.status === "ok" ? (
        <ContractDraftWorkspace locale={locale} copy={copy} projectId={projectId} data={result.data as DraftData} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{result.status === "failed" && result.httpStatus < 500 ? text.denied : text.unavailable}</CardTitle>
            <CardDescription>{copy.common.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </main>
  );
}

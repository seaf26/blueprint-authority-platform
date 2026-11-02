import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE, tenderPrequalification } from "@/server/auth/bff";

import { TenderPrequalificationWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Tender prequalification | Blueprint Authority",
  description: "Submit your company evidence for a registered Tender.",
};

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].prequalificationWorkspace;
  if (!handle) redirect("/auth/v2/login");

  const result = await tenderPrequalification(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  let errorTitle: string = copy.loadFailed;
  let errorDescription: string = copy.loadFailedDescription;
  if (result.status === "denied") {
    errorTitle = copy.accessDenied;
    errorDescription = copy.accessDeniedDescription;
  } else if (result.status === "inaccessible") {
    errorTitle = copy.tenderUnavailable;
    errorDescription = copy.tenderUnavailableDescription;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.intro}</p>
        </div>
        <Badge variant="secondary">Tender {tenderId.slice(0, 8)}</Badge>
      </div>

      {result.status === "ready" ? (
        <TenderPrequalificationWorkspace workspace={result.workspace} locale={locale} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{errorTitle}</CardTitle>
            <CardDescription>{errorDescription}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

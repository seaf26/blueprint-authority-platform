import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE, tenderSetupWorkFields } from "@/server/auth/bff";

import { TenderSetupWorkspace } from "./tender-setup-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const copy = dashboardMessages[resolveDashboardLocale(cookieStore.get("ba_locale")?.value)].workspace.tenderSetup;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.tenderSetup;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderSetupWorkFields(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  if (result.status !== "ready") {
    const denied = result.status === "denied";
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.description}</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>{denied ? copy.accessRequired : copy.loadFailed}</CardTitle>
            <CardDescription>{denied ? copy.accessDescription : copy.unavailableDescription}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return <TenderSetupWorkspace initialWorkFields={result.workFields} locale={locale} copy={copy} />;
}

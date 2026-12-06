import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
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
      <PageFrame locale={locale}>
        <PageHeader locale={locale} title={copy.title} description={copy.description} />
        <Card>
          <CardHeader>
            <CardTitle>{denied ? copy.accessRequired : copy.loadFailed}</CardTitle>
            <CardDescription>{denied ? copy.accessDescription : copy.unavailableDescription}</CardDescription>
          </CardHeader>
        </Card>
      </PageFrame>
    );
  }

  return <TenderSetupWorkspace initialWorkFields={result.workFields} locale={locale} copy={copy} />;
}

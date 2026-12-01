import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, manageableScopedAccessGrants, SESSION_COOKIE } from "@/server/auth/bff";

import { AccessAdministrationWorkspace } from "./access-administration-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${dashboardMessages[locale].accessAdministration.title} | Blueprint Authority` };
}

export default async function AccessAdministrationPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].accessAdministration;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await currentCustomer(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "unsupported") redirect("/unauthorized");

  if (result.status === "unavailable" || !result.customer.companyTypes.some((type) => ["Owner", "Consultant", "Contractor"].includes(type))) {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.description}</p>
        </header>
        <Card>
          <CardHeader>
            <CardTitle>{result.status === "unavailable" ? copy.unavailableTitle : copy.deniedTitle}</CardTitle>
            <CardDescription>{result.status === "unavailable" ? copy.unavailableDescription : copy.deniedDescription}</CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const managedGrants = await manageableScopedAccessGrants(handle);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="max-w-3xl text-muted-foreground text-sm">{copy.description}</p>
      </header>
      <AccessAdministrationWorkspace
        locale={locale}
        initialManageableGrants={managedGrants.status === "ready" ? managedGrants.grants : []}
        initialGrantCursor={managedGrants.status === "ready" ? managedGrants.nextCursor : null}
        grantListUnavailable={managedGrants.status !== "ready"}
      />
    </main>
  );
}

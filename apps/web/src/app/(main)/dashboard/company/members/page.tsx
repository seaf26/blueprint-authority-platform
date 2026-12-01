import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { CompanyMembersWorkspace, type InvitationRow, type MemberRow } from "./company-members-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].members.title} | Blueprint Authority` };
}

export default async function CompanyMembersPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = onboardingMessages[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  const shell = (title: string, description: string) => (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  );
  let body: React.ReactNode;
  if (customer.status !== "ready") {
    body = shell(copy.members.unavailableTitle, copy.members.unavailableDescription);
  } else {
    const [members, invitations] = await Promise.all([
      onboardingSessionRequest(handle, "GET", "/api/v1/company/members"),
      onboardingSessionRequest(handle, "GET", "/api/v1/company/invitations"),
    ]);
    if (members.status === "unauthenticated" || invitations.status === "unauthenticated") redirect("/auth/v2/login");
    if (members.status === "failed" && members.httpStatus === 403) body = shell(copy.members.deniedTitle, copy.members.deniedDescription);
    else if (members.status !== "ok" || invitations.status !== "ok") body = shell(copy.members.unavailableTitle, copy.members.unavailableDescription);
    else {
      body = (
        <CompanyMembersWorkspace
          locale={locale}
          copy={copy}
          members={(members.data as { items?: MemberRow[] } | null)?.items ?? []}
          invitations={(invitations.data as { items?: InvitationRow[] } | null)?.items ?? []}
        />
      );
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.members.title}</h1>
        <p className="max-w-3xl text-muted-foreground text-sm">{copy.members.description}</p>
      </header>
      {body}
    </main>
  );
}

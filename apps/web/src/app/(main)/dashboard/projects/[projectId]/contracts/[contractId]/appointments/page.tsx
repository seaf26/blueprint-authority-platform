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

import { type AppointmentRow, ConsultantAppointmentsPanel, type ConsultantCompany } from "../../../../../_components/consultant-appointments-panel";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].appointments.execution.title} | Blueprint Authority` };
}

export default async function ExecutionConsultantPage({ params }: { params: Promise<{ projectId: string; contractId: string }> }) {
  const [{ projectId, contractId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = await projectDashboardLocale(handle, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = onboardingMessages[locale];

  const [appointments, companies] = await Promise.all([
    onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${encodeURIComponent(contractId)}/execution-appointments`),
    onboardingSessionRequest(handle, "GET", "/api/v1/consultant-companies"),
  ]);
  if (appointments.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.appointments.execution.title}</h1>
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{copy.appointments.execution.back}</Link>
        </Button>
      </header>
      {appointments.status === "ok" ? (
        <ConsultantAppointmentsPanel
          kind="execution"
          targetId={contractId}
          locale={locale}
          copy={copy}
          appointments={(appointments.data as { items?: AppointmentRow[] } | null)?.items ?? []}
          companies={companies.status === "ok" ? ((companies.data as { items?: ConsultantCompany[] } | null)?.items ?? []) : []}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{appointments.status === "failed" && appointments.httpStatus === 403 ? copy.common.denied : copy.common.unavailable}</CardTitle>
            <CardDescription>{copy.appointments.execution.description}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </main>
  );
}

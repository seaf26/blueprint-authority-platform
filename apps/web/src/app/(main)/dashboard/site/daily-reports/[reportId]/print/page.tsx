import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import type { ContractLetterhead } from "@/components/print/letterhead";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dailyReportSheetCopy, isSheet } from "@/lib/site/daily-report-sheet";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { PrintableDailyReport, type PrintableReport } from "./printable-daily-report";

type Props = {
  params: Promise<{ reportId: string }>;
  searchParams: Promise<{ projectId?: string; contractId?: string }>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${dailyReportSheetCopy[locale].printTitle} | Blueprint Authority` };
}

/** The daily report on the paper "تقرير متابعة الأعمال" layout, with each party's own letterhead (owner request 2026-12-08). */
export default async function Page({ params, searchParams }: Props) {
  const [cookieStore, { reportId }, query] = await Promise.all([cookies(), params, searchParams]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let timeZone = "Africa/Cairo";
  const projectId = query.projectId ?? "";
  const contractId = query.contractId ?? "";
  let report: PrintableReport | null = null;
  let letterhead: ContractLetterhead | null = null;
  if ([reportId, projectId, contractId].every((value) => UUID.test(value))) {
    const [project, sheetResult, letterheadResult] = await Promise.all([
      permittedProjectDetails(handle, projectId),
      onboardingSessionRequest(
        handle,
        "GET",
        `/api/v1/contracts/${contractId}/site/daily-reports/${reportId}/sheet?projectId=${projectId}`,
      ),
      onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/letterhead`),
    ]);
    if (sheetResult.status === "unauthenticated") redirect("/auth/v2/login");
    if (project.status === "ready") {
      locale = project.project.settings.uiLocale ?? locale;
      timeZone = project.project.settings.timezone ?? timeZone;
    }
    if (sheetResult.status === "ok") {
      const data = sheetResult.data as {
        report?: PrintableReport["report"];
        sheet?: unknown;
        reportNumber?: number | null;
        issuedBy?: PrintableReport["issuedBy"];
      } | null;
      if (data?.report?.content && typeof data.report.reportDate === "string") {
        report = {
          report: data.report,
          sheet: isSheet(data.sheet) ? data.sheet : null,
          reportNumber: data.reportNumber ?? null,
          issuedBy: data.issuedBy ?? null,
        };
      }
    }
    if (letterheadResult.status === "ok") letterhead = letterheadResult.data as ContractLetterhead;
  }
  return (
    <PrintableDailyReport
      locale={locale}
      report={report}
      letterhead={letterhead}
      timeZone={timeZone}
      backHref={`/dashboard/site?${new URLSearchParams({ projectId, contractId }).toString()}`}
    />
  );
}

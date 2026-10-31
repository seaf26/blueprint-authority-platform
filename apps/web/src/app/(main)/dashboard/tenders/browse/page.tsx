import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE, tenderOpportunities } from "@/server/auth/bff";

import { RegisterInterestButton } from "./register-interest-button";

export const metadata = { title: "Browse Tenders | Blueprint Authority" };

function formatDate(value: string | null, locale: "en" | "ar"): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderOpportunities(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let content: ReactNode;
  if (result.status === "denied") {
    content = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.accessTitle}</CardTitle>
          <CardDescription>{copy.accessDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status !== "ready") {
    content = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.unavailableTitle}</CardTitle>
          <CardDescription>{copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.opportunities.length === 0) {
    content = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.emptyTitle}</CardTitle>
          <CardDescription>{copy.emptyDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else {
    content = (
      <div className="grid gap-4">
        {result.opportunities.map((opportunity) => (
          <Card key={opportunity.tenderId}>
            <CardHeader>
              <CardTitle>{opportunity.packageNumber}</CardTitle>
              <CardDescription>{opportunity.projectLabel}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h3 className="font-medium">{copy.scope}</h3>
                  <p className="text-muted-foreground text-sm">
                    {opportunity.scope.kind === "full_project"
                      ? copy.fullProject
                      : `${copy.sections}: ${opportunity.scope.sections.map((section) => (typeof section === "string" ? section : JSON.stringify(section))).join(", ") || "—"}`}
                  </p>
                </div>
                <div>
                  <h3 className="font-medium">{copy.requirements}</h3>
                  <ul className="text-muted-foreground list-inside list-disc text-sm">
                    {opportunity.requiredEvidence.map((item) => {
                      const kind = String(item);
                      const label = copy.evidenceLabels[kind as keyof typeof copy.evidenceLabels] ?? kind;
                      return <li key={kind}>{label}</li>;
                    })}
                  </ul>
                </div>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">{copy.published}</dt>
                  <dd>{formatDate(opportunity.issuedAt, locale)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{copy.prequalificationDue}</dt>
                  <dd>{formatDate(opportunity.initialDeadline, locale)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{copy.resubmissionDue}</dt>
                  <dd>{formatDate(opportunity.resubmissionDeadline, locale)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{copy.bidDue}</dt>
                  <dd>{formatDate(opportunity.bidDeadline, locale)}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {opportunity.registered ? (
                  <>
                    <p role="status" className="text-sm font-medium">
                      {copy.registered}
                    </p>
                    <Button asChild variant="outline">
                      <Link href="/dashboard/tenders">{copy.openRegistration}</Link>
                    </Button>
                  </>
                ) : (
                  <RegisterInterestButton
                    tenderId={opportunity.tenderId}
                    businessVersion={opportunity.businessVersion}
                    recordVersion={opportunity.recordVersion}
                    locale={locale}
                    canRegister={opportunity.canRegister}
                  />
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.description}</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard/tenders">{dashboardMessages[locale].nav.myTenders}</Link>
        </Button>
      </header>
      {content}
    </div>
  );
}

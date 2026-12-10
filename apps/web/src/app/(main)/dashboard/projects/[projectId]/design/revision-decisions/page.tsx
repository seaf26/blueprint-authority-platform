import { cookies } from "next/headers";
import { PageHeader } from "@/components/app/page-header";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ShortRef } from "@/components/short-ref";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, projectDesignCeoDecisionQueue, SESSION_COOKIE } from "@/server/auth/bff";

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  const copy = dashboardMessages[locale].workspace.design.ceoDecisionQueue;
  const result = await projectDesignCeoDecisionQueue(handle, projectId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  const date = (value: string) => {
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) return value;
    try {
      return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(instant);
    } catch {
      return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(instant);
    }
  };
  const elapsedAge = (value: string) => {
    const signedOffAt = new Date(value).getTime();
    const elapsedSeconds = (Date.now() - signedOffAt) / 1000;
    if (!Number.isFinite(signedOffAt) || elapsedSeconds < 0) return null;

    const unit =
      elapsedSeconds < 60 ? "second" : elapsedSeconds < 3600 ? "minute" : elapsedSeconds < 86400 ? "hour" : "day";
    const divisor = unit === "second" ? 1 : unit === "minute" ? 60 : unit === "hour" ? 3600 : 86400;
    const amount = unit === "second" ? Math.floor(elapsedSeconds) : Math.floor(elapsedSeconds / divisor);
    return new Intl.RelativeTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { numeric: "auto" }).format(-amount, unit);
  };

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader locale={locale} title={copy.title} description={copy.description} />
      <Card>
        <CardContent className="space-y-4">
          {result.status === "inaccessible" ? (
            <p role="status" className="text-muted-foreground text-sm">
              {copy.unavailable}
            </p>
          ) : null}
          {result.status === "unavailable" ? (
            <p role="status" className="text-muted-foreground text-sm">
              {copy.unavailable}
            </p>
          ) : null}
          {result.status === "ready" && result.items.length === 0 ? (
            <p role="status" className="text-muted-foreground text-sm">
              {copy.empty}
            </p>
          ) : null}
          {result.status === "ready"
            ? result.items.map((item) => {
                const age = elapsedAge(item.technicalSignoff.recordedAt);
                return (
                  <article key={item.revisionId} className="rounded-lg border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="font-semibold" dir="auto">
                          {item.drawingNumber} · {item.revisionCode}
                        </h2>
                        <p className="text-muted-foreground text-sm" dir="auto">
                          {item.drawingTitle}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {copy.discipline}: {dashboardMessages[locale].workspace.design.disciplines[item.discipline]}
                        </p>
                        <Badge variant="secondary">
                          {dashboardMessages[locale].workspace.design.revisionHistory.pendingApproval}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {item.canApprove ? <Badge variant="secondary">{copy.approve}</Badge> : null}
                        {item.canReject ? <Badge variant="secondary">{copy.reject}</Badge> : null}
                      </div>
                    </div>
                    <p className="mt-3 text-xs" dir="auto">
                      {copy.signedBy}: <ShortRef id={item.technicalSignoff.signedByCustomerAccountId} /> ·{" "}
                      {copy.signedAt}: {date(item.technicalSignoff.recordedAt)}
                    </p>
                    {age ? (
                      <Badge variant="outline" className="mt-2">
                        <time
                          dateTime={item.technicalSignoff.recordedAt}
                          title={date(item.technicalSignoff.recordedAt)}
                        >
                          {age}
                        </time>
                      </Badge>
                    ) : null}
                    <p className="text-muted-foreground mt-1 text-xs">
                      v{item.businessVersion} · {interpolate(copy.recordVersion, { version: item.concurrencyVersion })}
                    </p>
                    <Button asChild variant="outline" size="sm" className="mt-4">
                      <Link
                        href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(item.drawingId)}/revisions#revision-${encodeURIComponent(item.revisionId)}`}
                      >
                        {copy.openHistory}
                      </Link>
                    </Button>
                  </article>
                );
              })
            : null}
        </CardContent>
      </Card>
    </div>
  );
}

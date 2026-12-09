import Link from "next/link";

import { WhenCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, type DashboardLocaleCopy, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";

type Item = {
  breach_ref: { recordId: string };
  inspection_ref: { recordId: string };
  inspection_number: number | null;
  inspection_state: string;
  responsible_company_id: string;
  responsible_customer_account_id: string | null;
  submitted_at: string;
  original_due_at: string;
  adjusted_due_at: string;
  escalation_due_at: string;
  recorded_at: string;
  grade_outcome: { grade: string; graded_at: string } | null;
};

type Props = {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  page: number;
  result:
    | { status: "ready"; items: Item[]; page: number; hasMore: boolean }
    | { status: "unauthenticated" | "denied" | "inaccessible" | "invalid" | "unavailable" };
};

function date(value: string, locale: DashboardLocale) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

export function ConsultantSlaBreachHistory({ locale, projectId, contractId, page, result }: Props) {
  const copy: DashboardLocaleCopy<(typeof dashboardMessages)["en"]["workspace"]["siteInspectionSlaHistory"]> =
    dashboardMessages[locale].workspace.siteInspectionSlaHistory;
  const statuses = copy.statusLabels as Record<string, string>;
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/site-inspection-sla/history`;
  const status = result.status === "ready" ? null : result.status === "inaccessible" || result.status === "denied" ? copy.inaccessible : copy.unavailable;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {status ? <p role="status" className="text-muted-foreground text-sm">{status}</p> : null}
        {result.status === "ready" && result.items.length === 0 ? (
          <p className="text-muted-foreground text-sm">{copy.empty}</p>
        ) : null}
        {result.status === "ready" && result.items.length > 0 ? (
          <ol className="space-y-4">
            {result.items.map((item) => (
              <li key={item.breach_ref.recordId}>
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <CardTitle className="text-base">
                        {copy.inspection}{" "}
                        <bdi dir="auto">{item.inspection_number ?? item.inspection_ref.recordId}</bdi>
                      </CardTitle>
                      <Badge variant="outline">
                        <bdi dir="auto">{statuses[item.inspection_state] ?? item.inspection_state}</bdi>
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <Fact label={copy.responsibleCompany} value={item.responsible_company_id} dir="ltr" />
                      {item.responsible_customer_account_id ? <Fact label={copy.responsibleAccount} value={item.responsible_customer_account_id} dir="ltr" /> : null}
                      <Fact label={copy.submittedAt} value={date(item.submitted_at, locale)} />
                      <Fact label={copy.originalDueAt} value={date(item.original_due_at, locale)} />
                      <Fact label={copy.adjustedDueAt} value={date(item.adjusted_due_at, locale)} />
                      <Fact label={copy.escalationDueAt} value={date(item.escalation_due_at, locale)} />
                      <Fact label={copy.recordedAt} value={date(item.recorded_at, locale)} />
                    </dl>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                      <div>
                        <span className="text-muted-foreground">{copy.grade}: </span>
                        {item.grade_outcome ? (
                          <>
                            <bdi dir="auto">{item.grade_outcome.grade}</bdi>{" · "}
                            <span className="text-muted-foreground">{copy.gradedAt}: </span>
                            <bdi dir="auto">{date(item.grade_outcome.graded_at, locale)}</bdi>
                          </>
                        ) : <span className="text-muted-foreground">{copy.ungraded}</span>}
                      </div>
                      <WhenCanOpenSiteInspections>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/dashboard/site/inspections/${encodeURIComponent(item.inspection_ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}`}>
                            {copy.open}
                          </Link>
                        </Button>
                      </WhenCanOpenSiteInspections>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        ) : null}
        <div className="flex items-center justify-between gap-3 border-t pt-4">
          {page > 1 ? <Button asChild variant="outline"><Link href={`${base}?page=${page - 1}`}>{copy.previous}</Link></Button> : <span />}
          <span className="text-muted-foreground text-sm">{interpolate(copy.page, { page })}</span>
          {result.status === "ready" && result.hasMore ? <Button asChild variant="outline"><Link href={`${base}?page=${page + 1}`}>{copy.next}</Link></Button> : <span />}
        </div>
        <p className="text-muted-foreground text-xs">{copy.readOnly}</p>
      </CardContent>
    </Card>
  );
}

function Fact({ label, value, dir = "auto" }: { label: string; value: string; dir?: "auto" | "ltr" }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words"><bdi dir={dir}>{value}</bdi></dd>
    </div>
  );
}

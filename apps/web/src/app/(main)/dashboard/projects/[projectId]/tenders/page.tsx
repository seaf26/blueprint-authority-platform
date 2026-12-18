import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import { type DashboardLocale, dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { type ProjectTender, parseProjectTenders, tenderStep } from "./project-tenders.mjs";

type Props = { params: Promise<{ projectId: string }> };
type Copy = (typeof dashboardMessages)[DashboardLocale]["projectTenders"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  return { title: dashboardMessages[locale].projectTenders.metadataTitle };
}

/** Owner request 10 Dec 2026: one page for the project's tenders, with where each stands and what to open. */
export default async function Page({ params }: Props) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = UUID.test(projectId)
    ? await Promise.all([
        permittedProjectDetails(handle, projectId),
        onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(projectId)}/tenders`),
      ])
    : [null, null];
  if (project?.status === "unauthenticated" || result?.status === "unauthenticated") redirect("/auth/v2/login");
  if (project?.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project?.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  const list = result?.status === "ok" ? parseProjectTenders(result.data, projectId) : null;

  const copy = dashboardMessages[locale].projectTenders;
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}`;
  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <div className="flex flex-wrap gap-2">
            {list?.canCreate ? (
              <Button asChild>
                <Link href={`${base}/tenders/new`}>{copy.prepare}</Link>
              </Button>
            ) : null}
            {list?.canCreate ? (
              <Button asChild variant="outline">
                <Link href={`${base}/tenders/boq-sheets`}>{boqSheetCopy[locale].pageTitle}</Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={`${base}/documents`}>{copy.documents}</Link>
            </Button>
          </div>
        }
      />
      {list === null || list.items.length === 0 ? (
        <p className="text-muted-foreground rounded-md border border-dashed px-4 py-6 text-sm">
          {list === null ? copy.unavailable : copy.empty}
        </p>
      ) : null}
      {list?.items.map((item) => (
        <TenderCard key={item.tenderId} copy={copy} item={item} locale={locale} projectId={projectId} when={when} />
      ))}
    </div>
  );
}

function TenderCard({
  copy,
  item,
  locale,
  projectId,
  when,
}: {
  copy: Copy;
  item: ProjectTender;
  locale: DashboardLocale;
  projectId: string;
  when: Intl.DateTimeFormat;
}) {
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const step = tenderStep(item, Date.now());
  const tender = `/dashboard/tenders/${encodeURIComponent(item.tenderId)}`;
  const scope = `?projectId=${encodeURIComponent(projectId)}`;
  const dates: [string, string | null][] = [
    [copy.issued, item.issuedAt],
    [copy.bidDeadline, item.bidDeadline],
    item.openedAt ? [copy.opened, item.openedAt] : [copy.opening, item.openingAt],
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <bdi>{item.packageNumber}</bdi>
        </CardTitle>
        <CardDescription>{copy.steps[step]}</CardDescription>
        <CardAction>
          <Badge variant="outline">{copy.states[item.state]}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          {dates.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value ? when.format(new Date(value)) : copy.notSet}</dd>
            </div>
          ))}
        </dl>
        {item.counts ? (
          <dl className="grid grid-cols-3 gap-3 border-t pt-4 text-sm">
            {(
              [
                [copy.registered, item.counts.registered],
                [copy.qualified, item.counts.qualified],
                [copy.bids, item.counts.bidSubmitted],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{numbers.format(value)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {item.links.status ? (
            <Button asChild>
              <Link href={`${tender}/status${scope}`}>{copy.openTender}</Link>
            </Button>
          ) : null}
          {item.links.openingSession ? (
            <Button asChild variant="outline">
              <Link href={`${tender}/opening-session${scope}`}>{copy.openAward}</Link>
            </Button>
          ) : null}
          {item.links.addenda ? (
            <Button asChild variant="outline">
              <Link href={`${tender}/addenda${scope}`}>{copy.addenda}</Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

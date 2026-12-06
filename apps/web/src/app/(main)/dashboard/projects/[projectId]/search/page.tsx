import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Search } from "lucide-react";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import {
  excerpt,
  normaliseSearch,
  type ProjectSearch,
  parseProjectSearch,
  projectSearchApiPath,
  SEARCH_MAX,
  type SearchGroup,
} from "./project-search.mjs";

type Props = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].projectSearch;
  return { title: copy.metadataTitle, description: copy.description };
}

/** Stitch shared navigation search: the project's drawings, comments and transmittals the reader can already open. */
export default async function Page({ params, searchParams }: Props) {
  const [{ projectId }, search, cookieStore] = await Promise.all([params, searchParams, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const raw = Array.isArray(search.q) ? search.q[0] : search.q;
  const typed = typeof raw === "string" ? raw.slice(0, 300) : "";
  const query = normaliseSearch(typed);
  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    query ? onboardingSessionRequest(handle, "GET", projectSearchApiPath(projectId, query)) : Promise.resolve(null),
  ]);
  if (project.status === "unauthenticated" || result?.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const copy = dashboardMessages[locale].projectSearch;
  const found = result?.status === "ok" ? parseProjectSearch(result.data) : null;
  if (result && (!found || found.projectId !== projectId.toLowerCase())) return <Unavailable locale={locale} />;

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{copy.backToProject}</Link>
          </Button>
        }
      />
      <form method="get" aria-label={copy.title} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <label htmlFor="project-search-q" className="text-sm font-medium">
            {copy.label}
          </label>
          <Input
            id="project-search-q"
            name="q"
            type="search"
            dir="auto"
            defaultValue={typed}
            placeholder={copy.placeholder}
            minLength={2}
            maxLength={SEARCH_MAX}
            required
            autoFocus={!query}
          />
        </div>
        <Button type="submit">
          <Search aria-hidden="true" />
          {copy.submit}
        </Button>
      </form>
      {typed && !query ? (
        <p className="text-muted-foreground text-sm" role="status">
          {copy.tooShort}
        </p>
      ) : null}
      {found ? <Results locale={locale} projectId={projectId} found={found} /> : null}
    </PageFrame>
  );
}

function Results({ locale, projectId, found }: { locale: DashboardLocale; projectId: string; found: ProjectSearch }) {
  const copy = dashboardMessages[locale].projectSearch;
  const exportsCopy = dashboardMessages[locale].designExports;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;
  const stages = dashboardMessages[locale].transmittalRegister.stages;
  const design = `/dashboard/projects/${encodeURIComponent(projectId)}/design`;
  const label = (record: Record<string, string>, key: string) => record[key] ?? key;
  const link = "font-medium underline-offset-4 hover:underline";

  return (
    <section aria-live="polite" className="flex flex-col gap-4">
      <h2 className="text-base font-semibold">
        <bdi>{interpolate(copy.resultsFor, { query: found.query })}</bdi>
      </h2>
      <ResultGroup locale={locale} title={copy.drawings} group={found.drawings}>
        {found.drawings.items.map((hit) => (
          <li key={hit.drawingId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
            <Link className={link} href={`${design}/drawings/${encodeURIComponent(hit.drawingId)}/revisions`}>
              <bdi dir="ltr">{hit.drawingNumber}</bdi>
            </Link>
            <span dir="auto">{hit.title}</span>
            <Badge variant="outline">{disciplines[hit.discipline]}</Badge>
          </li>
        ))}
      </ResultGroup>
      <ResultGroup
        locale={locale}
        title={copy.comments}
        group={found.comments}
        note={found.comments.complete ? null : copy.incomplete}
      >
        {found.comments.items.map((hit) => (
          <li key={hit.commentId} className="flex flex-col gap-1 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Link className={link} href={`${design}/comments/${encodeURIComponent(hit.commentId)}`}>
                <bdi dir="ltr">{hit.drawingNumber}</bdi>
              </Link>
              <Badge variant="outline">{disciplines[hit.discipline]}</Badge>
              <Badge variant={hit.classification === "major" ? "default" : "secondary"}>
                {label(exportsCopy.classifications, hit.classification)}
              </Badge>
              <span className="text-muted-foreground text-xs">{label(exportsCopy.commentStates, hit.state)}</span>
            </div>
            <p className="text-muted-foreground text-sm" dir="auto">
              {excerpt(hit.text, found.query)}
            </p>
          </li>
        ))}
      </ResultGroup>
      <ResultGroup
        locale={locale}
        title={copy.transmittals}
        group={found.transmittals}
        note={found.transmittals.complete ? null : copy.incompleteTransmittals}
      >
        {found.transmittals.items.map((hit) => (
          <li key={hit.transmittalId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
            <Link className={link} href={`${design}/transmittals/${encodeURIComponent(hit.transmittalId)}`}>
              {hit.issueNumber ? <bdi dir="ltr">{hit.issueNumber}</bdi> : copy.draftTransmittal}
            </Link>
            <span className="text-sm" dir="auto">
              {interpolate(copy.fromTo, { from: hit.consultantLabel, to: hit.recipientLabel })}
            </span>
            <Badge variant="outline">{stages[hit.stage]}</Badge>
            <span className="text-muted-foreground text-xs">
              {hit.disciplines.map((discipline) => disciplines[discipline]).join(" · ")}
            </span>
          </li>
        ))}
      </ResultGroup>
    </section>
  );
}

function ResultGroup({
  locale,
  title,
  group,
  note,
  children,
}: {
  locale: DashboardLocale;
  title: string;
  group: SearchGroup<unknown>;
  note?: string | null;
  children: React.ReactNode;
}) {
  const copy = dashboardMessages[locale].projectSearch;
  const count = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  let body: React.ReactNode = <ul className="divide-y">{children}</ul>;
  if (!group.available) body = <p className="text-muted-foreground text-sm">{copy.notReadable}</p>;
  else if (group.items.length === 0) body = <p className="text-muted-foreground text-sm">{copy.none}</p>;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {title}
          {group.available ? <Badge variant="secondary">{count.format(group.items.length)}</Badge> : null}
        </CardTitle>
        {group.more || note ? (
          <CardDescription>{[group.more ? copy.more : null, note].filter(Boolean).join(" ")}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].projectSearch;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}

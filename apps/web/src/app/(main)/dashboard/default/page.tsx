import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjects, SESSION_COOKIE } from "@/server/auth/bff";
import { PermittedProjectSiteQualitySummaries } from "../projects/permitted-project-site-quality-summaries";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectList;
  return {
    title: copy.metadataTitle,
    description: copy.metadataDescription,
    alternates: {
      canonical: "/dashboard/projects",
    },
  };
}

const designDisciplines = ["architectural", "structural", "mep", "low-current", "civil"] as const;

type PageProps = {
  searchParams: Promise<{
    cursor?: string | string[];
    phase?: string | string[];
    design_discipline?: string | string[];
    notice?: string | string[];
  }>;
};

export default async function Page({ searchParams }: PageProps) {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectList;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const params = await searchParams;
  const showTemplateNotice = params.notice === "template-route";
  const cursorValue = params.cursor;
  const cursor = typeof cursorValue === "string" ? cursorValue : null;
  const phaseValue = params.phase;
  const disciplineValue = params.design_discipline;
  const selectedDiscipline =
    phaseValue === "Design" &&
    typeof disciplineValue === "string" &&
    designDisciplines.some((code) => code === disciplineValue)
      ? disciplineValue
      : null;
  const validScope =
    (phaseValue === undefined && disciplineValue === undefined) ||
    (phaseValue === "Design" && selectedDiscipline !== null);
  const validCursor =
    cursorValue === undefined ||
    (typeof cursorValue === "string" &&
      cursorValue.length <= 512 &&
      /^c1_[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(cursorValue));

  if (!handle) redirect("/auth/v2/login");
  if (!validCursor) return <ProjectStatus locale={locale} message={copy.invalidLink} />;
  if (!validScope) return <ProjectStatus locale={locale} message={copy.invalidFilter} />;

  const selectors = selectedDiscipline
    ? { phase: "Design" as const, designDiscipline: selectedDiscipline as (typeof designDisciplines)[number] }
    : {};
  const scopeQuery = selectedDiscipline
    ? `?phase=Design&design_discipline=${encodeURIComponent(selectedDiscipline)}`
    : "";
  const result = await permittedProjects(handle, cursor, selectors);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "unsupported") {
    return <ProjectStatus locale={locale} message={copy.unsupported} />;
  }
  if (result.status === "unavailable") {
    return <ProjectStatus locale={locale} message={copy.unavailable} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{copy.title}</h1>
          <p className="text-muted-foreground max-w-3xl text-sm leading-6">{copy.description}</p>
        </div>
        <Button asChild><Link href="/dashboard/projects/new">{copy.createProject}</Link></Button>
      </header>

      {showTemplateNotice ? (
        <Alert>
          <AlertTitle>{copy.templateNoticeTitle}</AlertTitle>
          <AlertDescription>{copy.templateNoticeDescription}</AlertDescription>
        </Alert>
      ) : null}

      <nav className="flex flex-wrap items-center gap-2" aria-label={copy.filterLabel}>
        <Button asChild size="sm" variant={selectedDiscipline === null ? "default" : "outline"}>
          <Link href="/dashboard/projects">{copy.allAccess}</Link>
        </Button>
        {designDisciplines.map((code) => (
          <Button asChild key={code} size="sm" variant={selectedDiscipline === code ? "default" : "outline"}>
            <Link href={`/dashboard/projects?phase=Design&design_discipline=${encodeURIComponent(code)}`}>
              {copy.disciplines[code]}
            </Link>
          </Button>
        ))}
      </nav>

      <PermittedProjectSiteQualitySummaries
        key={JSON.stringify(result.projects.map(({ id, label }) => [id, label]))}
        locale={locale}
        projects={result.projects.map(({ id, label }) => ({ id, label }))}
      />

      <Card>
        <CardHeader>
          <CardTitle>{copy.yourProjects}</CardTitle>
          <CardDescription>{copy.accessDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {result.projects.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">{copy.noProjects}</p>
              <p className="text-muted-foreground mt-1 text-sm">{copy.noProjectsHelp}</p>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {result.projects.map((project) => (
                <li key={project.id}>
                  <Card className="h-full transition-colors hover:border-primary/40">
                    <CardContent className="flex h-full flex-col justify-between gap-5 p-5">
                      <div className="min-w-0 space-y-2">
                        <Link
                          className="block truncate text-base font-semibold underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          href={`/dashboard/projects/${encodeURIComponent(project.id)}${scopeQuery}`}
                        >
                          {project.label}
                        </Link>
                        <details className="text-xs">
                          <summary className="text-muted-foreground w-fit cursor-pointer">{copy.projectIdentifier}</summary>
                          <bdi className="mt-1 block break-all text-muted-foreground" dir="ltr">{project.id}</bdi>
                        </details>
                        <Badge variant="secondary">
                          {dashboardMessages[locale].workspace.projectList.recordVersion.replace(
                            "{version}",
                            String(project.recordVersion),
                          )}
                        </Badge>
                      </div>
                      <div className="flex justify-end">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/dashboard/projects/${encodeURIComponent(project.id)}${scopeQuery}`}>
                            {copy.open}
                          </Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {result.nextCursor ? (
        <div className="flex justify-end">
          <Button asChild variant="outline">
            <Link
              href={`/dashboard/projects${scopeQuery ? `${scopeQuery}&` : "?"}cursor=${encodeURIComponent(result.nextCursor)}`}
            >
              {copy.next}
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ProjectStatus({ message, locale }: { message: string; locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].workspace.projectList;
  return (
    <div className="mx-auto w-full max-w-5xl" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/projects">{copy.reloadProjects}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

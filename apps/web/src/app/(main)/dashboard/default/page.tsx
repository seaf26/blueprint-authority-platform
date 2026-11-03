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

export const metadata: Metadata = {
  title: "Projects | Blueprint Authority",
  description: "Projects currently available to your account.",
  alternates: {
    canonical: "/dashboard/default",
  },
};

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
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{copy.title}</h1>
        <p className="text-muted-foreground max-w-3xl text-sm leading-6">{copy.description}</p>
      </div>

      {showTemplateNotice ? (
        <Alert>
          <AlertTitle>{copy.templateNoticeTitle}</AlertTitle>
          <AlertDescription>{copy.templateNoticeDescription}</AlertDescription>
        </Alert>
      ) : null}

      <nav className="flex flex-wrap items-center gap-2" aria-label={copy.filterLabel}>
        <Button asChild size="sm" variant={selectedDiscipline === null ? "default" : "outline"}>
          <Link href="/dashboard/default">{copy.allAccess}</Link>
        </Button>
        {designDisciplines.map((code) => (
          <Button asChild key={code} size="sm" variant={selectedDiscipline === code ? "default" : "outline"}>
            <Link href={`/dashboard/default?phase=Design&design_discipline=${encodeURIComponent(code)}`}>
              {copy.disciplines[code]}
            </Link>
          </Button>
        ))}
      </nav>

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
            <ul className="divide-y">
              {result.projects.map((project) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  key={project.id}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{project.label}</p>
                    <p className="text-muted-foreground mt-1 truncate text-xs">{project.id}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="secondary">
                      {dashboardMessages[locale].workspace.projectList.recordVersion.replace(
                        "{version}",
                        String(project.recordVersion),
                      )}
                    </Badge>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/projects/${encodeURIComponent(project.id)}${scopeQuery}`}>
                        {copy.open}
                      </Link>
                    </Button>
                  </div>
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
              href={`/dashboard/default${scopeQuery ? `${scopeQuery}&` : "?"}cursor=${encodeURIComponent(result.nextCursor)}`}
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
            <Link href="/dashboard/default">{copy.reloadProjects}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

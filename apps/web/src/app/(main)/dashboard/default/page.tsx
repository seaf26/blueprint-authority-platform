import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { permittedProjects, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Projects | Blueprint Authority",
  description: "Projects currently available to your account.",
  alternates: {
    canonical: "/dashboard/default",
  },
};

const designDisciplines = [
  ["architectural", "Architecture"],
  ["structural", "Structure"],
  ["mep", "MEP"],
  ["low-current", "Low current"],
  ["civil", "Civil"],
] as const;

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
    designDisciplines.some(([code]) => code === disciplineValue)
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
  if (!validCursor)
    return <ProjectStatus message="This page link is invalid. Go back to the project list and try again." />;
  if (!validScope)
    return <ProjectStatus message="This Design filter is invalid. Choose a discipline from the project list." />;

  const selectors = selectedDiscipline
    ? { phase: "Design" as const, designDiscipline: selectedDiscipline as (typeof designDisciplines)[number][0] }
    : {};
  const scopeQuery = selectedDiscipline
    ? `?phase=Design&design_discipline=${encodeURIComponent(selectedDiscipline)}`
    : "";
  const result = await permittedProjects(handle, cursor, selectors);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "unsupported") {
    return <ProjectStatus message="This account is not set up for project access yet." />;
  }
  if (result.status === "unavailable") {
    return <ProjectStatus message="Projects could not be loaded right now. Refresh the page to try again." />;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="text-muted-foreground text-sm">Projects available to your account right now.</p>
      </div>

      {showTemplateNotice ? (
        <Alert>
          <AlertTitle>Template page unavailable</AlertTitle>
          <AlertDescription>This template page is not available in Blueprint Authority.</AlertDescription>
        </Alert>
      ) : null}

      <nav className="flex flex-wrap items-center gap-2" aria-label="Filter projects by Design discipline">
        <Button asChild size="sm" variant={selectedDiscipline === null ? "default" : "outline"}>
          <Link href="/dashboard/default">All project access</Link>
        </Button>
        {designDisciplines.map(([code, label]) => (
          <Button asChild key={code} size="sm" variant={selectedDiscipline === code ? "default" : "outline"}>
            <Link href={`/dashboard/default?phase=Design&design_discipline=${encodeURIComponent(code)}`}>{label}</Link>
          </Button>
        ))}
      </nav>

      <Card>
        <CardHeader>
          <CardTitle>Your projects</CardTitle>
          <CardDescription>Access is checked from your current company and project permissions.</CardDescription>
        </CardHeader>
        <CardContent>
          {result.projects.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No projects are available to this account yet.</p>
              <p className="text-muted-foreground mt-1 text-sm">
                Ask your company administrator to check your project access.
              </p>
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
                    <Badge variant="secondary">Record v{project.recordVersion}</Badge>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/projects/${encodeURIComponent(project.id)}${scopeQuery}`}>
                        Open project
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
              Next projects
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ProjectStatus({ message }: { message: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>Projects</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/default">Reload projects</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

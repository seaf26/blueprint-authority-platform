import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

import { NewProjectForm } from "../new-project-form";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectList;
  return { title: `${copy.createProject} | Blueprint Authority`, description: copy.createProjectDescription };
}

export default async function NewProjectPage() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectList;
  return (
    <main lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.createProject}</h1>
          <p className="text-muted-foreground text-sm">{copy.createProjectDescription}</p>
        </div>
        <Button asChild variant="outline"><Link href="/dashboard/projects">{copy.yourProjects}</Link></Button>
      </header>
      <NewProjectForm locale={locale} copy={copy} />
    </main>
  );
}

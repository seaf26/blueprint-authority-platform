import { cookies } from "next/headers";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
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
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={[{ label: copy.yourProjects, href: "/dashboard/projects" }, { label: copy.createProject }]}
        title={copy.createProject}
        description={copy.createProjectDescription}
      />
      <NewProjectForm locale={locale} copy={copy} />
    </PageFrame>
  );
}

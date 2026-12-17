import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryTitle } from "@/lib/company/work-items";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { activeTenderWorkFields, permittedProjectDetails, projectDocuments, SESSION_COOKIE } from "@/server/auth/bff";
import { workCategories } from "@/server/company-rates";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { TenderPublicationForm } from "./tender-publication-form";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }): Promise<Metadata> {
  const [cookieStore, { projectId }] = await Promise.all([cookies(), params]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const fallbackLocale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = await projectDashboardLocale(handle, projectId, fallbackLocale);
  const copy = dashboardMessages[locale].tenderPublication;

  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].tenderPublication;
  const { projectId } = await params;
  locale = await projectDashboardLocale(handle, projectId, locale);
  copy = dashboardMessages[locale].tenderPublication;
  if (!handle) redirect("/auth/v2/login");

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const fields = await activeTenderWorkFields(handle);
  if (fields.status === "unauthenticated") redirect("/auth/v2/login");
  const documents = await projectDocuments(handle, projectId);
  if (documents.status === "unauthenticated") redirect("/auth/v2/login");
  // Spec 359 part 4: "Which part of the works?" lists the company's switched-on categories (fixed list if unavailable).
  const library = await workCategories(handle);
  const workSections = (library?.categories ?? [])
    .filter((category) => category.active)
    .map((category) => ({ id: category.id, title: categoryTitle(category, 128) }))
    .filter((section) => section.title !== "");

  let content: ReactNode;
  if (project.status !== "ready") {
    content = (
      <PublicationNotice
        title={project.status === "inaccessible" ? copy.projectUnavailable : copy.projectLoadFailed}
        description={copy.projectUnavailableDescription}
      />
    );
  } else if (fields.status !== "ready") {
    content = (
      <PublicationNotice
        title={fields.status === "denied" ? copy.workFieldsDenied : copy.workFieldsUnavailable}
        description={copy.workFieldsDescription}
      />
    );
  } else if (documents.status !== "ready") {
    content = <PublicationNotice title={copy.documentsUnavailable} description={copy.documentsDescription} />;
  } else if (fields.workFields.length === 0) {
    content = <PublicationNotice title={copy.noWorkFields} description={copy.noWorkFieldsDescription} />;
  } else {
    content = (
      <TenderPublicationForm
        projectId={projectId}
        workFields={fields.workFields}
        workSections={workSections}
        documents={documents.documents}
        locale={locale}
        timeZone={project.project.settings.timezone ?? "UTC"}
        copy={copy}
      />
    );
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        locale={locale}
        title={copy.createTitle}
        meta={project.status === "ready" ? <bdi dir="auto">{project.project.label}</bdi> : null}
        actions={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/documents`}>{copy.manageDocuments}</Link>
          </Button>
        }
      />

      {content}
    </div>
  );
}

function PublicationNotice({ title, description }: { title: string; description: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  );
}

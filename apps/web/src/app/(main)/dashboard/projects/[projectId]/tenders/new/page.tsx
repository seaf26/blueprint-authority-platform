import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { activeTenderWorkFields, permittedProjectDetails, projectDocuments, SESSION_COOKIE } from "@/server/auth/bff";

import { TenderPublicationForm } from "./tender-publication-form";

export const metadata: Metadata = {
  title: "Create Tender | Blueprint Authority",
  description: "Prepare an Owner supplied Tender package from a permitted project.",
};

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  const { projectId } = await params;
  if (!handle) redirect("/auth/v2/login");

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const fields = await activeTenderWorkFields(handle);
  if (fields.status === "unauthenticated") redirect("/auth/v2/login");
  const documents = await projectDocuments(handle, projectId);
  if (documents.status === "unauthenticated") redirect("/auth/v2/login");

  let content: ReactNode;
  if (project.status !== "ready") {
    content = (
      <PublicationNotice
        title={project.status === "inaccessible" ? "Project unavailable" : "Project could not be loaded"}
        description="Tender preparation requires a project currently visible to your account."
      />
    );
  } else if (fields.status !== "ready") {
    content = (
      <PublicationNotice
        title={
          fields.status === "denied" ? "Current account cannot list work fields" : "Work fields could not be loaded"
        }
        description="The work-field list is provided by the API. Refresh to retry; contact platform support if the list is not configured."
      />
    );
  } else if (documents.status !== "ready") {
    content = (
      <PublicationNotice
        title="Project documents unavailable"
        description="Tender sources must come from the current project document register."
      />
    );
  } else if (fields.workFields.length === 0) {
    content = (
      <PublicationNotice
        title="No work fields are configured"
        description="A platform administrator must add an active work field before a Tender package can be prepared. No sample fields are shown."
      />
    );
  } else {
    content = (
      <TenderPublicationForm projectId={projectId} workFields={fields.workFields} documents={documents.documents} />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Create a Tender package</h1>
          <p className="text-muted-foreground text-sm">
            {project.status === "ready" ? project.project.label : `Project ${projectId}`}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>Project overview</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/documents`}>Manage project documents</Link>
        </Button>
      </div>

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

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { permittedProjectDetails, projectDocuments, SESSION_COOKIE } from "@/server/auth/bff";

import { ProjectDocumentRegister } from "./project-document-register";

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  const { projectId } = await params;
  if (!handle) redirect("/auth/v2/login");
  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    projectDocuments(handle, projectId),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Project documents</h1>
          <p className="text-muted-foreground text-sm">
            {project.status === "ready" ? project.project.label : `Project ${projectId}`}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>Project overview</Link>
        </Button>
      </div>
      {result.status === "ready" ? (
        <ProjectDocumentRegister projectId={projectId} documents={result.documents} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              {result.status === "inaccessible" ? "Project documents unavailable" : "Documents could not be loaded"}
            </CardTitle>
            <CardDescription>
              Only the current Owner Tender publisher can manage these exact file versions.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

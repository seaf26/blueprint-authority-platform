import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { projectDesignDrawings, projectDesignTenderReadiness, SESSION_COOKIE } from "@/server/auth/bff";

import { DisciplineReadiness } from "./discipline-readiness";

export const metadata: Metadata = {
  title: "Design drawing register | Blueprint Authority",
  description: "Registered drawing metadata for a permitted project.",
};

type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const { projectId } = await params;
  const query = await searchParams;
  const scopeQuery =
    query.phase === "Design" && typeof query.design_discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(query.design_discipline)}`
      : "";
  if (!handle) redirect("/auth/v2/login");

  const [result, readiness] = await Promise.all([
    projectDesignDrawings(handle, projectId),
    projectDesignTenderReadiness(handle, projectId),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (readiness.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Design drawing register</h1>
          <p className="text-muted-foreground text-sm">Project {projectId}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}${scopeQuery}`}>Project overview</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registered drawings</CardTitle>
          <CardDescription>
            Current project access is checked by the API. This list shows drawing registration metadata only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DrawingListContent result={result} projectId={projectId} scopeQuery={scopeQuery} />
        </CardContent>
      </Card>

      <DisciplineReadiness projectId={projectId} result={readiness} />

      <Card>
        <CardHeader>
          <CardTitle>Transmittal review</CardTitle>
          <CardDescription>
            Owner receipt assignment and the exact packages currently assigned for your review.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/review${scopeQuery}`}>
              Open review workspace
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Design review comments</CardTitle>
          <CardDescription>
            Open comments assigned to your account or visible through your current discipline access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
              Open comment inbox
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function DrawingListContent({
  result,
  projectId,
  scopeQuery,
}: {
  result: Awaited<ReturnType<typeof projectDesignDrawings>>;
  projectId: string;
  scopeQuery: string;
}) {
  if (result.status === "unauthenticated") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Your session has expired. Sign in again to continue.
      </p>
    );
  }
  if (result.status === "inaccessible") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        This project or its Design register is unavailable to your account.
      </p>
    );
  }
  if (result.status === "unavailable") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        The drawing register could not be loaded. Refresh the page to try again.
      </p>
    );
  }
  if (result.drawings.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="font-medium">No drawings are registered for this project yet.</p>
        <p className="text-muted-foreground mt-1 text-sm">
          A project Design lead can add drawing records when the register is configured.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left">
            <th className="py-3 pr-4 font-medium">Number</th>
            <th className="py-3 pr-4 font-medium">Title</th>
            <th className="py-3 pr-4 font-medium">Discipline</th>
            <th className="py-3 pr-4 font-medium">Type</th>
            <th className="py-3 pr-4 font-medium">Scale</th>
            <th className="py-3 pr-4 font-medium">State</th>
            <th className="py-3 font-medium">Record</th>
          </tr>
        </thead>
        <tbody>
          {result.drawings.map((drawing) => (
            <tr className="border-b last:border-0" key={drawing.id}>
              <td className="py-3 pr-4 font-medium">
                <Link
                  className="underline-offset-4 hover:underline"
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawing.id)}/revisions${scopeQuery}`}
                >
                  {drawing.drawingNumber}
                </Link>
              </td>
              <td className="py-3 pr-4">{drawing.title}</td>
              <td className="py-3 pr-4 capitalize">{drawing.discipline.replaceAll("-", " ")}</td>
              <td className="py-3 pr-4">{drawing.drawingType}</td>
              <td className="py-3 pr-4">{drawing.scale ?? "—"}</td>
              <td className="py-3 pr-4">
                <Badge variant="secondary">{drawing.status}</Badge>
              </td>
              <td className="py-3">v{drawing.recordVersion}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

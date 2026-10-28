import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderPrequalification } from "@/server/auth/bff";

import { TenderPrequalificationWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Tender prequalification | Blueprint Authority",
  description: "Submit your company evidence for a registered Tender.",
};

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await tenderPrequalification(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Tender prequalification</h1>
          <p className="text-muted-foreground text-sm">Upload the required company documents and submit their exact versions for review.</p>
        </div>
        <Badge variant="secondary">Tender {tenderId.slice(0, 8)}</Badge>
      </div>

      {result.status === "ready" ? (
        <TenderPrequalificationWorkspace workspace={result.workspace} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{result.status === "denied" ? "Access not allowed" : result.status === "inaccessible" ? "Tender unavailable" : "Could not load Tender requirements"}</CardTitle>
            <CardDescription>
              {result.status === "denied"
                ? "Your current Contractor account does not have permission to manage this Tender registration."
                : result.status === "inaccessible"
                  ? "No active registration for your company is available for this Tender."
                  : "The requirements could not be loaded. Refresh the page to try again."}
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

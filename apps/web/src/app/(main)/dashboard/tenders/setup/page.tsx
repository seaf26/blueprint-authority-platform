import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderSetupWorkFields } from "@/server/auth/bff";

import { TenderSetupWorkspace } from "./tender-setup-workspace";

export const metadata: Metadata = {
  title: "Tender setup | Blueprint Authority",
  description: "Manage the Tender work-field catalog and project-specific qualification criteria.",
};

export default async function Page() {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderSetupWorkFields(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  if (result.status !== "ready") {
    const denied = result.status === "denied";
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Tender setup</h1>
          <p className="text-muted-foreground text-sm">
            Manage the Tender work-field list and project qualification criteria.
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>{denied ? "Protected Platform access required" : "Tender setup could not be loaded"}</CardTitle>
            <CardDescription>
              {denied
                ? "This page is available only to an account with the current Platform Tender setup permission. That permission can be assigned only through the protected Platform administration flow, which is not available in this build yet."
                : "The live Tender setup API is unavailable. Refresh the page to try again."}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return <TenderSetupWorkspace initialWorkFields={result.workFields} />;
}

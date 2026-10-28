import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { companySubscription, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Company billing | Blueprint Authority",
  description: "View your company's accepted platform plan and current subscription period.",
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

function unavailableCopy(status: string) {
  switch (status) {
    case "denied":
      return { title: "Billing access required", description: "Your current account cannot view company billing." };
    case "inaccessible":
      return { title: "No subscription information available", description: "Your company does not have a subscription record available to this account." };
    default:
      return { title: "Billing information could not be loaded", description: "Refresh the page to try again." };
  }
}

export default async function Page() {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await companySubscription(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const unavailable = unavailableCopy(result.status);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Company billing</h1>
        <p className="text-muted-foreground text-sm">Accepted platform plan terms and the current period for your company.</p>
      </div>

      {result.status === "ready" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>{result.subscription.acceptedPlan.code}</CardTitle>
                  <CardDescription>Accepted plan version {result.subscription.acceptedPlan.version}</CardDescription>
                </div>
                <Badge variant={result.subscription.state === "active" ? "secondary" : "outline"}>{result.subscription.state}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Price</span><span>{result.subscription.acceptedPlan.amountMinor} minor units {result.subscription.acceptedPlan.currency}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Billing interval</span><span>{result.subscription.acceptedPlan.intervalCount} {result.subscription.acceptedPlan.intervalUnit}{result.subscription.acceptedPlan.intervalCount === 1 ? "" : "s"}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Accepted</span><span>{dateLabel(result.subscription.acceptedPlan.acceptedAt)}</span></div>
              {Object.keys(result.subscription.acceptedPlan.entitlements).length > 0 ? (
                <div className="border-t pt-3">
                  <p className="text-muted-foreground mb-2">Plan terms</p>
                  <dl className="grid gap-2">
                    {Object.entries(result.subscription.acceptedPlan.entitlements).map(([name, value]) => (
                      <div className="flex justify-between gap-4" key={name}>
                        <dt className="text-muted-foreground">{name}</dt>
                        <dd className="text-right">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Current period</CardTitle>
              <CardDescription>Period status is shown from the platform subscription record.</CardDescription>
            </CardHeader>
            <CardContent>
              {result.subscription.currentPeriod ? (
                <div className="space-y-3 text-sm">
                  <Badge variant={result.subscription.currentPeriod.state === "verified" ? "secondary" : "outline"}>{result.subscription.currentPeriod.state}</Badge>
                  <p>{dateLabel(result.subscription.currentPeriod.startsAt)} – {dateLabel(result.subscription.currentPeriod.endsAt)}</p>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">No current billing period is recorded.</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{unavailable.title}</CardTitle>
            <CardDescription>{unavailable.description}</CardDescription>
          </CardHeader>
        </Card>
      )}

      <p className="text-muted-foreground text-xs">This view is read-only. Checkout and payment processing are not available here.</p>
    </div>
  );
}

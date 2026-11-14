import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBillingNumber } from "@/lib/billing-format.mjs";
import { dashboardMessages, interpolate, resolveDashboardLocale, type DashboardLocaleCopy } from "@/lib/i18n/dashboard-locale";
import { companySubscription, SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return {
    title: `${dashboardMessages[locale].companyBilling.title} | Blueprint Authority`,
    description: dashboardMessages[locale].companyBilling.description,
  };
}

function dateLabel(value: string, locale: "en" | "ar") {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function stateLabel(state: string, labels: Record<string, string>) {
  return labels[state] ?? state;
}

function dateMessage(message: string, date: string) {
  const [before, after = ""] = message.split("{date}");
  return <>{before}<bdi dir="auto">{date}</bdi>{after}</>;
}

function entitlementValue(
  value: unknown,
  locale: "en" | "ar",
  labels: { yes: string; no: string; notSet: string; emptyArray: string; emptyObject: string },
): ReactNode {
  if (value === null) return <span className="text-muted-foreground">{labels.notSet}</span>;
  if (typeof value === "boolean") return labels[value ? "yes" : "no"];
  if (typeof value === "number") {
    return <bdi dir="auto">{formatBillingNumber(value, locale)}</bdi>;
  }
  if (typeof value === "string") return <bdi dir="auto">{value}</bdi>;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground">{labels.emptyArray}</span>;
    return (
      <ul className="list-inside list-disc space-y-1 text-end">
        {value.map((item, index) => <li key={index}>{entitlementValue(item, locale, labels)}</li>)}
      </ul>
    );
  }
  if (typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) return <span className="text-muted-foreground">{labels.emptyObject}</span>;
    return (
      <dl className="grid gap-2">
        {entries.map(([name, item]) => (
          <div className="grid gap-1 sm:grid-cols-[minmax(8rem,1fr)_2fr]" key={name}>
            <dt className="text-muted-foreground text-start"><bdi dir="auto">{name}</bdi></dt>
            <dd className="text-end">{entitlementValue(item, locale, labels)}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return <span className="text-muted-foreground">{labels.notSet}</span>;
}

function intervalLabel(
  count: number,
  unitName: string,
  units: Record<string, { one: string; two?: string; other: string }>,
) {
  const unit = units[unitName];
  const label = unit ? unit[count === 1 ? "one" : count === 2 ? "two" : "other"] ?? unit.other : unitName;
  return `${count} ${label}`;
}

function unavailableCopy(
  status: string,
  copy: DashboardLocaleCopy<(typeof dashboardMessages)["en"]["companyBilling"]>,
) {
  switch (status) {
    case "denied":
      return { title: copy.deniedTitle, description: copy.deniedDescription };
    case "inaccessible":
      return { title: copy.inaccessibleTitle, description: copy.inaccessibleDescription };
    default:
      return { title: copy.unavailableTitle, description: copy.unavailableDescription };
  }
}

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].companyBilling;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await companySubscription(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const unavailable = unavailableCopy(result.status, copy);
  const localeIntervalUnits = copy.intervalUnits as Record<string, { one: string; two?: string; other: string }>;
  const statusLabels = copy.states as Record<string, string>;
  const entitlementLabels = copy.entitlementValues;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>

      {result.status === "ready" ? (
        <Card aria-live="polite">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">{copy.operationalAccess}</CardTitle>
              <Badge variant={result.subscription.mutationAccess.allowsContractSiteMutation ? "secondary" : "outline"}>
                <bdi dir="auto">{stateLabel(result.subscription.mutationAccess.status, copy.accessStates)}</bdi>
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="text-sm">
            {result.subscription.mutationAccess.allowsContractSiteMutation && result.subscription.mutationAccess.accessUntil ? (
              <div className="space-y-2">
                <p>
                  {dateMessage(
                    result.subscription.mutationAccess.status === "grace" ? copy.accessRecovery : copy.accessAllowed,
                    dateLabel(result.subscription.mutationAccess.accessUntil, locale),
                  )}
                </p>
                <p className="text-muted-foreground text-xs">{copy.accessScopeNote}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-muted-foreground">{copy.accessUnavailable}</p>
                <p className="text-muted-foreground text-xs">{copy.accessScopeNote}</p>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {result.status === "ready" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle><bdi dir="auto">{result.subscription.acceptedPlan.code}</bdi></CardTitle>
                  <CardDescription>
                    {interpolate(copy.acceptedVersion, { version: result.subscription.acceptedPlan.version })}
                  </CardDescription>
                </div>
                <Badge variant={result.subscription.state === "active" ? "secondary" : "outline"}>
                  <bdi dir="auto">{stateLabel(result.subscription.state, statusLabels)}</bdi>
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">{copy.price}</span>
                <span>
                  <bdi dir="auto">{result.subscription.acceptedPlan.amountMinor}</bdi> {copy.minorUnits}{" "}
                  <bdi dir="auto">{result.subscription.acceptedPlan.currency}</bdi>
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">{copy.interval}</span>
                <span>
                  <bdi dir="auto">{intervalLabel(
                    result.subscription.acceptedPlan.intervalCount,
                    result.subscription.acceptedPlan.intervalUnit,
                    localeIntervalUnits,
                  )}</bdi>
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">{copy.accepted}</span>
                <bdi dir="auto">{dateLabel(result.subscription.acceptedPlan.acceptedAt, locale)}</bdi>
              </div>
              {Object.keys(result.subscription.acceptedPlan.entitlements).length > 0 ? (
                <div className="border-t pt-3">
                  <p className="text-muted-foreground mb-2">{copy.planTerms}</p>
                  <dl className="grid gap-2">
                    {Object.entries(result.subscription.acceptedPlan.entitlements).map(([name, value]) => (
                      <div className="grid gap-1 sm:grid-cols-[minmax(8rem,1fr)_2fr]" key={name}>
                        <dt className="text-muted-foreground"><bdi dir="auto">{name}</bdi></dt>
                        <dd className="text-end">{entitlementValue(value, locale, entitlementLabels)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{copy.currentPeriod}</CardTitle>
              <CardDescription>{copy.periodDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              {result.subscription.currentPeriod ? (
                <div className="space-y-3 text-sm">
                  <Badge variant={result.subscription.currentPeriod.state === "verified" ? "secondary" : "outline"}>
                    <bdi dir="auto">{stateLabel(result.subscription.currentPeriod.state, statusLabels)}</bdi>
                  </Badge>
                  <p>
                    <bdi dir="auto">{dateLabel(result.subscription.currentPeriod.startsAt, locale)}</bdi>
                    {" – "}
                    <bdi dir="auto">{dateLabel(result.subscription.currentPeriod.endsAt, locale)}</bdi>
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">{copy.noPeriod}</p>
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

      <p className="text-muted-foreground text-xs">{copy.readOnly}</p>
    </div>
  );
}

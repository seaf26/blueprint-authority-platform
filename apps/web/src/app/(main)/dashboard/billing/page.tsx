import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBillingNumber } from "@/lib/billing-format.mjs";
import { dashboardMessages, interpolate, resolveDashboardLocale, type DashboardLocaleCopy } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { companySubscription, SESSION_COOKIE } from "@/server/auth/bff";

import { StatCards } from "../_components/stat-cards";
import { WorkspaceHeader } from "../_components/workspace-header";
import { subscriptionPeriodProgress } from "./subscription-period.mjs";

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

function shortDate(value: string, locale: "en" | "ar") {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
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
  // "month" and the Arabic dual "شهران" already carry the count.
  if (unit && count === 1) return unit.one;
  if (unit?.two && count === 2) return unit.two;
  return `${count} ${unit ? unit.other : unitName}`;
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
  const count = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const period = result.status === "ready" ? result.subscription.currentPeriod : null;
  const progress = period ? subscriptionPeriodProgress({ startsAt: period.startsAt, endsAt: period.endsAt, now: Date.now() }) : null;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <WorkspaceHeader locale={locale} eyebrow={copy.eyebrow} title={copy.title} description={copy.description} />

      <p className="rounded-md border px-4 py-3 text-sm leading-6">
        <span className="font-medium">{copy.separateTitle}</span> {copy.separateBody}
      </p>

      {result.status === "ready" ? (
        <>
          <StatCards
            label={copy.statsLabel}
            cards={[
              {
                id: "plan",
                label: copy.statPlan,
                // Plan codes are long identifiers; a smaller size keeps them on one or two clean lines.
                value: (
                  <span className="block text-base leading-6 break-words">
                    <bdi dir="auto">{result.subscription.acceptedPlan.code}</bdi>
                  </span>
                ),
                note: (
                  <>
                    {interpolate(copy.acceptedVersion, { version: count.format(result.subscription.acceptedPlan.version) })}
                    {" · "}
                    {stateLabel(result.subscription.state, statusLabels)}
                  </>
                ),
              },
              {
                id: "price",
                label: copy.price,
                value: (
                  <bdi dir="ltr">
                    {formatMoneyMinor(result.subscription.acceptedPlan.amountMinor, result.subscription.acceptedPlan.currency, locale)}
                  </bdi>
                ),
                note: interpolate(copy.statPriceNote, {
                  interval: intervalLabel(
                    result.subscription.acceptedPlan.intervalCount,
                    result.subscription.acceptedPlan.intervalUnit,
                    localeIntervalUnits,
                  ),
                }),
              },
              {
                id: "period",
                label: copy.currentPeriod,
                value: progress ? interpolate(copy.daysLeft, { days: count.format(progress.remainingDays) }) : "—",
                note: period ? interpolate(copy.statPeriodNote, { date: shortDate(period.endsAt, locale) }) : copy.noPeriod,
              },
              {
                id: "access",
                label: copy.operationalAccess,
                value: stateLabel(result.subscription.mutationAccess.status, copy.accessStates),
                note: result.subscription.mutationAccess.accessUntil
                  ? interpolate(copy.statAccessNote, { date: shortDate(result.subscription.mutationAccess.accessUntil, locale) })
                  : copy.statAccessClosed,
              },
            ]}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle>{copy.currentPeriod}</CardTitle>
                    <CardDescription>{copy.periodDescription}</CardDescription>
                  </div>
                  {period ? (
                    <Badge variant={period.state === "verified" ? "secondary" : "outline"}>
                      <bdi dir="auto">{stateLabel(period.state, statusLabels)}</bdi>
                    </Badge>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {period ? (
                  <>
                    <dl className="grid gap-2">
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">{copy.periodStarts}</dt>
                        <dd><bdi dir="auto">{dateLabel(period.startsAt, locale)}</bdi></dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">{copy.periodEnds}</dt>
                        <dd><bdi dir="auto">{dateLabel(period.endsAt, locale)}</bdi></dd>
                      </div>
                    </dl>
                    {progress ? (
                      <div className="space-y-2">
                        <div
                          role="progressbar"
                          aria-label={copy.periodProgress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={progress.percentElapsed}
                          className="bg-muted h-2 overflow-hidden rounded-full"
                        >
                          <div className="bg-foreground h-full" style={{ width: `${progress.percentElapsed}%` }} />
                        </div>
                        <p className="text-muted-foreground text-xs">
                          {interpolate(copy.periodElapsed, {
                            elapsed: count.format(progress.elapsedDays),
                            remaining: count.format(progress.remainingDays),
                          })}
                        </p>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="text-muted-foreground">{copy.noPeriod}</p>
                )}
              </CardContent>
            </Card>

            <Card aria-live="polite">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle>{copy.operationalAccess}</CardTitle>
                    <CardDescription>{copy.accessDescription}</CardDescription>
                  </div>
                  <Badge variant={result.subscription.mutationAccess.allowsContractSiteMutation ? "secondary" : "outline"}>
                    <bdi dir="auto">{stateLabel(result.subscription.mutationAccess.status, copy.accessStates)}</bdi>
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {result.subscription.mutationAccess.allowsContractSiteMutation && result.subscription.mutationAccess.accessUntil ? (
                  <p>
                    {dateMessage(
                      result.subscription.mutationAccess.status === "grace" ? copy.accessRecovery : copy.accessAllowed,
                      dateLabel(result.subscription.mutationAccess.accessUntil, locale),
                    )}
                  </p>
                ) : (
                  <p className="text-muted-foreground">{copy.accessUnavailable}</p>
                )}
                <p className="text-muted-foreground text-xs leading-5">{copy.graceNote}</p>
                <p className="text-muted-foreground text-xs leading-5">{copy.accessScopeNote}</p>
              </CardContent>
            </Card>
          </div>
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{unavailable.title}</CardTitle>
            <CardDescription>{unavailable.description}</CardDescription>
          </CardHeader>
        </Card>
      )}

      <section aria-label={copy.rulesLabel} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {copy.rules.map((rule, index) => (
          <div key={rule.title} className="space-y-1.5 rounded-md border p-4">
            <p className="text-muted-foreground text-xs font-medium">{interpolate(copy.ruleNumber, { number: count.format(index + 1) })}</p>
            <p className="text-sm font-medium">{rule.title}</p>
            <p className="text-muted-foreground text-xs leading-5">{rule.body}</p>
          </div>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{copy.lapseTitle}</CardTitle>
          <CardDescription className="max-w-3xl leading-6">{copy.lapseDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-sm font-medium">{copy.lapseStops}</p>
            <ul className="space-y-2 text-sm">
              {copy.stops.map((item) => (
                <li key={item.area} className="border-foreground border-s-2 ps-3">
                  <span className="font-medium">{item.area}:</span> <span className="text-muted-foreground">{item.actions}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{copy.lapseKeeps}</p>
            <ul className="space-y-2 text-sm">
              {copy.keeps.map((item) => (
                <li key={item} className="text-muted-foreground border-s-2 ps-3">{item}</li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      {result.status === "ready" ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.planTerms}</CardTitle>
            <CardDescription>
              {interpolate(copy.planTermsDescription, { date: dateLabel(result.subscription.acceptedPlan.acceptedAt, locale) })}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            {Object.keys(result.subscription.acceptedPlan.entitlements).length > 0 ? (
              <dl className="grid gap-2">
                {Object.entries(result.subscription.acceptedPlan.entitlements).map(([name, value]) => (
                  <div className="grid gap-1 sm:grid-cols-[minmax(8rem,1fr)_2fr]" key={name}>
                    <dt className="text-muted-foreground"><bdi dir="auto">{name}</bdi></dt>
                    <dd className="text-end">{entitlementValue(value, locale, entitlementLabels)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted-foreground">{copy.noPlanTerms}</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <p className="text-muted-foreground text-xs">{copy.readOnly}</p>
    </div>
  );
}

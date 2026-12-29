import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { cn } from "cn";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WORKERS_PAGE, type WorkersOverview, workersDayPage, workersWeekPage } from "@/lib/company/workers";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { WORKERS_PATH } from "@/server/company-workers";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export type WorkersTab = "day" | "week" | "rates";
export type WorkersSearch = { place?: string | string[]; day?: string | string[] };
export type Loaded<T> = { data: T | null; refused: boolean };

/** Spec 373: signs the reader in, reads what every one of the three pages needs, and answers in their language. */
export async function openWorkersPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  const read = async <T,>(path: string): Promise<Loaded<T>> => {
    const result = await onboardingSessionRequest(handle, "GET", path);
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    return result.status === "ok"
      ? { data: result.data as T, refused: false }
      : { data: null, refused: result.status === "failed" && result.httpStatus === 404 };
  };
  const overview: Loaded<WorkersOverview> =
    customer.status === "ready" ? await read<WorkersOverview>(WORKERS_PATH) : { data: null, refused: false };
  return { locale, overview, read };
}

export async function workersPageTitle(tab: WorkersTab): Promise<string> {
  const copy = companyWorkersCopy[resolveDashboardLocale((await cookies()).get("ba_locale")?.value)];
  const name = { day: null, week: copy.weekTab, rates: copy.ratesTab }[tab];
  return `${name ? `${copy.title}: ${name}` : copy.title} | Blueprint Authority`;
}

/** Header, the plain sentence that nothing is paid here, and the way between the pages. */
export function WorkersFrame({
  locale,
  tab,
  overview,
  place,
  day,
  failed,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly tab: WorkersTab;
  readonly overview: Loaded<WorkersOverview>;
  readonly place?: string;
  readonly day?: string;
  readonly failed: boolean;
  readonly children?: ReactNode;
}) {
  const copy = companyWorkersCopy[locale];
  const first = overview.data?.places[0]?.id;
  const site = place && place !== "all" ? place : first;
  const on = day ?? overview.data?.today;
  const ratesRefused = tab === "rates" && overview.data !== null && !overview.data.seesRates;
  const tabs: { id: WorkersTab; label: string; href: string }[] = [
    { id: "day", label: copy.dayTab, href: site && on ? workersDayPage(site, on) : WORKERS_PAGE },
    ...(site && on ? [{ id: "week" as const, label: copy.weekTab, href: workersWeekPage(place ?? site, on) }] : []),
    ...(overview.data?.seesRates
      ? [{ id: "rates" as const, label: copy.ratesTab, href: `${WORKERS_PAGE}/rates` }]
      : []),
  ];
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={
          <>
            {copy.description} <strong className="text-foreground font-medium">{copy.notPaidHere}</strong>
          </>
        }
      />
      {overview.data && tabs.length > 1 ? (
        <nav aria-label={copy.sections} className="flex flex-wrap gap-1 border-b">
          {tabs.map(({ id, label, href }) => (
            <Link
              key={id}
              aria-current={id === tab ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium",
                id === tab
                  ? "border-primary text-foreground"
                  : "text-muted-foreground hover:text-foreground border-transparent",
              )}
              href={href}
              prefetch={false}
            >
              {label}
            </Link>
          ))}
        </nav>
      ) : null}
      {children}
      {failed || !overview.data ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>
              {overview.refused ? copy.notForYou : ratesRefused ? copy.errors.denied : copy.unavailable}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}
      {overview.data?.places.length === 0 && tab !== "rates" ? <p className="text-sm">{copy.noSites}</p> : null}
    </PageFrame>
  );
}

import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { cn } from "cn";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LEAVE_PAGE, type LeaveOverview } from "@/lib/company/leave";
import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { LEAVE_PATH } from "@/server/company-leave";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export type LeaveTab = "leave" | "people" | "types";
export type Loaded<T> = { data: T | null; refused: boolean };

/** Spec 377: signs the reader in, reads what every leave page needs, and answers in their language. */
export async function openLeavePage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const customer = await currentCustomer(handle);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  if (customer.status === "unsupported") redirect("/unauthorized");

  const read = async <T,>(path: string | null): Promise<Loaded<T>> => {
    if (path === null) return { data: null, refused: true };
    if (customer.status !== "ready") return { data: null, refused: false };
    const result = await onboardingSessionRequest(handle, "GET", path);
    if (result.status === "unauthenticated") redirect("/auth/v2/login");
    return result.status === "ok"
      ? { data: result.data as T, refused: false }
      : { data: null, refused: result.status === "failed" && result.httpStatus === 404 };
  };
  return { locale, overview: await read<LeaveOverview>(LEAVE_PATH), read };
}

/** The tab never names a person: tab titles stay in the browser's history. */
export async function leavePageTitle(tab: LeaveTab): Promise<string> {
  const copy = companyLeaveCopy[resolveDashboardLocale((await cookies()).get("ba_locale")?.value)];
  const name = { leave: null, people: copy.peopleTab, types: copy.typesTab }[tab];
  return `${name ? `${copy.title}: ${name}` : copy.title} | Blueprint Authority`;
}

/** Header and the way between the pages; what each person may not open is not shown to them. */
export function LeaveFrame({
  locale,
  tab,
  overview,
  failed,
  heading,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly tab: LeaveTab;
  readonly overview: Loaded<LeaveOverview>;
  /** What this page needed and did not get. */
  readonly failed: Loaded<unknown> | null;
  /** A page about one request or one person. */
  readonly heading?: { title: ReactNode; description?: ReactNode; crumb: string };
  readonly children?: ReactNode;
}) {
  const copy = companyLeaveCopy[locale];
  const data = overview.data;
  const tabs: { id: LeaveTab; label: string; href: string }[] = [
    { id: "leave", label: copy.leaveTab, href: LEAVE_PAGE },
    ...(data?.handlesDays ? [{ id: "people" as const, label: copy.peopleTab, href: `${LEAVE_PAGE}/people` }] : []),
    ...(data?.isHr || data?.isDirector
      ? [{ id: "types" as const, label: copy.typesTab, href: `${LEAVE_PAGE}/types` }]
      : []),
  ];
  const problem = data ? failed : overview;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={
          heading
            ? [
                tab === "people"
                  ? { label: copy.peopleTab, href: `${LEAVE_PAGE}/people` }
                  : { label: copy.title, href: LEAVE_PAGE },
                { label: heading.crumb },
              ]
            : undefined
        }
        title={heading?.title ?? copy.title}
        description={heading ? heading.description : `${copy.description} ${copy.notPay}`}
      />
      {data && !heading && tabs.length > 1 ? (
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
      {problem && !problem.data ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{problem.refused ? copy.notForYou : copy.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      ) : null}
    </PageFrame>
  );
}

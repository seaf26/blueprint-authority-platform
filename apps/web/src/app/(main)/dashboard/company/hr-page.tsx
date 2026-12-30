import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { cn } from "cn";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export type Loaded<T> = { data: T | null; refused: boolean };
/** A page about one record: its name, and the way back. */
export type Heading = {
  title: ReactNode;
  description?: ReactNode;
  crumb: string;
  parent: { label: string; href: string };
};
type Words = {
  title: string;
  sections: string;
  unavailableTitle: string;
  unavailable: string;
  notForYou: string;
};

/** Signs the reader in and hands out a way to read the server's pages of one part of HR, in their language. */
export async function openHrPage() {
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
  return { locale, read };
}

/** Header, the way between the pages of one part of HR, and a plain sentence when a page could not be read. */
export function HrFrame({
  locale,
  copy,
  description,
  tabs,
  tab,
  needed,
  heading,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly copy: Words;
  readonly description: string;
  /** What a person may not open is not shown to them. */
  readonly tabs: readonly { id: string; label: string; href: string }[];
  readonly tab: string;
  /** What this page needs, in the order it was read. */
  readonly needed: readonly Loaded<unknown>[];
  readonly heading?: Heading;
  readonly children?: ReactNode;
}) {
  const problem = needed.find(({ data }) => !data);
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={heading ? [heading.parent, { label: heading.crumb }] : undefined}
        title={heading?.title ?? copy.title}
        description={heading ? heading.description : description}
      />
      {!heading && tabs.length > 1 ? (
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
      {problem ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{problem.refused ? copy.notForYou : copy.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        children
      )}
    </PageFrame>
  );
}

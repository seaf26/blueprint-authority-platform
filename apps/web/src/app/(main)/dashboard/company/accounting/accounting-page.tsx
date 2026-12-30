import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { type AccountingCopy, accountingCopy } from "@/lib/i18n/accounting-copy";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import type { AccountingRead } from "@/server/company-accounting";

type Tab = keyof AccountingCopy["tabs"];

export async function accountingTitle(tab: Tab) {
  const copy = accountingCopy[resolveDashboardLocale((await cookies()).get("ba_locale")?.value)];
  return { title: `${copy.tabs[tab]} | ${copy.title} | Blueprint Authority` };
}

/** One page of the books (spec 370): reads it, and says plainly when the person or the company cannot have it yet. */
export async function AccountingPage<T>({
  title,
  help,
  read,
  noAmounts,
  children,
}: {
  title: (copy: AccountingCopy) => string;
  help: (copy: AccountingCopy, data: T | null) => string;
  read: (handle: string) => Promise<AccountingRead<T>>;
  /** True when this person gets no amounts on the page, so the currency line would only confuse. */
  noAmounts?: (data: T) => boolean;
  children: (data: T, locale: DashboardLocale) => ReactNode;
}) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = accountingCopy[locale];
  const result = await read(handle);
  const data = result.status === "ready" ? result.data : null;
  const amounts = data !== null && !noAmounts?.(data);
  const intro = [help(copy, data), copy.private, amounts ? copy.inPounds : ""].filter(Boolean).join(" ");
  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={title(copy)} description={intro} />
      {result.status === "ready" ? (
        children(result.data, locale)
      ) : result.status === "inaccessible" ? (
        <EmptyState title={copy.noAccess} description={copy.noAccessHelp} />
      ) : result.status === "not-started" ? (
        <EmptyState
          title={copy.notStarted}
          description={copy.notStartedHelp}
          action={
            <Button asChild variant="outline" className="min-h-11 px-4">
              <Link href="/dashboard/company/members" prefetch={false}>
                {copy.giveRole}
              </Link>
            </Button>
          }
        />
      ) : (
        <EmptyState title={copy.failed} />
      )}
    </PageFrame>
  );
}

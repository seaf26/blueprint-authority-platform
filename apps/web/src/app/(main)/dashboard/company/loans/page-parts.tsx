import type { ReactNode } from "react";

import { cookies } from "next/headers";

import { LOANS_PAGE, type LoanOverview } from "@/lib/company/loans";
import { companyLoansCopy } from "@/lib/i18n/company-loans-copy";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { LOANS_PATH } from "@/server/company-loans";

import { type Heading, HrFrame, type Loaded, openHrPage } from "../hr-page";

export type LoanTab = "loans" | "rules";

/** Spec 379: what every loan page needs. */
export async function openLoanPage() {
  const { locale, read } = await openHrPage();
  return { locale, read, overview: await read<LoanOverview>(LOANS_PATH) };
}

/** The tab never names a person: tab titles stay in the browser's history. */
export async function loanPageTitle(tab: LoanTab): Promise<string> {
  const copy = companyLoansCopy[resolveDashboardLocale((await cookies()).get("ba_locale")?.value)];
  return `${tab === "rules" ? `${copy.title}: ${copy.rulesTab}` : copy.title} | Blueprint Authority`;
}

export function LoanFrame({
  locale,
  tab,
  overview,
  needed = [],
  heading,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly tab: LoanTab;
  readonly overview: Loaded<LoanOverview>;
  readonly needed?: readonly Loaded<unknown>[];
  readonly heading?: Heading;
  readonly children?: ReactNode;
}) {
  const copy = companyLoansCopy[locale];
  return (
    <HrFrame
      copy={copy}
      description={`${copy.description} ${copy.notMoved}`}
      heading={heading}
      locale={locale}
      needed={[overview, ...needed]}
      tab={tab}
      tabs={[
        { id: "loans", label: copy.loansTab, href: LOANS_PAGE },
        ...(overview.data?.readsRules ? [{ id: "rules", label: copy.rulesTab, href: `${LOANS_PAGE}/rules` }] : []),
      ]}
    >
      {children}
    </HrFrame>
  );
}

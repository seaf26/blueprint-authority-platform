import type { ReactNode } from "react";

import { cookies } from "next/headers";

import { OVERTIME_PAGE, type OvertimeOverview, overtimeMonthPage } from "@/lib/company/overtime";
import { companyOvertimeCopy } from "@/lib/i18n/company-overtime-copy";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { OVERTIME_PATH } from "@/server/company-overtime";

import { type Heading, HrFrame, type Loaded, openHrPage } from "../hr-page";

export type OvertimeTab = "overtime" | "months" | "rules";

/** Spec 378: what every overtime page needs. */
export async function openOvertimePage() {
  const { locale, read } = await openHrPage();
  return { locale, read, overview: await read<OvertimeOverview>(OVERTIME_PATH) };
}

/** The tab never names a person: tab titles stay in the browser's history. */
export async function overtimePageTitle(tab: OvertimeTab): Promise<string> {
  const copy = companyOvertimeCopy[resolveDashboardLocale((await cookies()).get("ba_locale")?.value)];
  const name = { overtime: null, months: copy.monthsTab, rules: copy.rulesTab }[tab];
  return `${name ? `${copy.title}: ${name}` : copy.title} | Blueprint Authority`;
}

export function OvertimeFrame({
  locale,
  tab,
  overview,
  needed = [],
  heading,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly tab: OvertimeTab;
  readonly overview: Loaded<OvertimeOverview>;
  readonly needed?: readonly Loaded<unknown>[];
  readonly heading?: Heading;
  readonly children?: ReactNode;
}) {
  const copy = companyOvertimeCopy[locale];
  const tabs = [
    { id: "overtime", label: copy.overtimeTab, href: OVERTIME_PAGE },
    ...(overview.data?.readsAll
      ? [
          { id: "months", label: copy.monthsTab, href: overtimeMonthPage(overview.data.thisMonth) },
          { id: "rules", label: copy.rulesTab, href: `${OVERTIME_PAGE}/rules` },
        ]
      : []),
  ];
  return (
    <HrFrame
      copy={copy}
      description={`${copy.description} ${copy.notPay}`}
      heading={heading}
      locale={locale}
      needed={[overview, ...needed]}
      tab={tab}
      tabs={tabs}
    >
      {children}
    </HrFrame>
  );
}

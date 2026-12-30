import type { Metadata } from "next";

import { monthText, OVERTIME_PAGE, type OvertimePersonMonth, overtimeMonthPage } from "@/lib/company/overtime";
import { personJob, personName } from "@/lib/company/people";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy } from "@/lib/i18n/company-overtime-copy";
import { type OvertimePersonContext, overtimePersonPath } from "@/server/company-overtime";

import { OvertimeFrame, openOvertimePage, overtimePageTitle } from "../../../../page-parts";
import { PersonMonth } from "./person-month";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await overtimePageTitle("months") };
}

/** Spec 378: one person's month, for the person, HR and the directors. */
export default async function OvertimePersonPage({ params }: OvertimePersonContext) {
  const { month, personId } = await params;
  const { locale, overview, read } = await openOvertimePage();
  const data = await read<OvertimePersonMonth>(overtimePersonPath(month, personId));
  const copy = companyOvertimeCopy[locale];
  const theirs = data.data && !data.data.isMe ? data.data.person : null;
  return (
    <OvertimeFrame
      heading={{
        title: theirs ? <bdi>{fill(copy.monthOf, { person: personName(theirs, locale) })}</bdi> : copy.myOvertime,
        description: theirs ? <bdi>{personJob(theirs, locale)}</bdi> : undefined,
        crumb: data.data ? monthText(data.data.month, locale) : copy.monthsTab,
        parent:
          theirs && data.data
            ? { label: copy.monthsTab, href: overtimeMonthPage(data.data.month) }
            : { label: copy.title, href: OVERTIME_PAGE },
      }}
      locale={locale}
      needed={[data]}
      overview={overview}
      tab="months"
    >
      {data.data ? <PersonMonth key={`${month}/${personId}`} initial={data.data} locale={locale} /> : null}
    </OvertimeFrame>
  );
}

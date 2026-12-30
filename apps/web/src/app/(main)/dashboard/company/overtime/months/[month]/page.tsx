import type { Metadata } from "next";

import { type OvertimeMonth, overtimeMonthPage } from "@/lib/company/overtime";
import { type OvertimeMonthContext, overtimeMonthPath } from "@/server/company-overtime";

import { OvertimeFrame, openOvertimePage, overtimePageTitle } from "../../page-parts";
import { MonthLinks } from "../month-parts";
import { MonthList } from "./month-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await overtimePageTitle("months") };
}

/** Spec 378: everyone's overtime in one month, for HR to check. Directors read it. */
export default async function OvertimeMonthPage({ params }: OvertimeMonthContext) {
  const { month } = await params;
  const { locale, overview, read } = await openOvertimePage();
  const data = await read<OvertimeMonth>(overtimeMonthPath(month));
  return (
    <OvertimeFrame locale={locale} needed={[data]} overview={overview} tab="months">
      {data.data ? (
        <>
          <MonthLinks href={overtimeMonthPage} locale={locale} month={month} thisMonth={data.data.thisMonth} />
          <MonthList data={data.data} locale={locale} />
        </>
      ) : null}
    </OvertimeFrame>
  );
}

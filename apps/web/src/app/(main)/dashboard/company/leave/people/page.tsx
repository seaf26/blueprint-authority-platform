import type { Metadata } from "next";

import type { LeavePeople } from "@/lib/company/leave";
import { LEAVE_PATH, leaveYearQuery } from "@/server/company-leave";

import { LeaveFrame, leavePageTitle, openLeavePage } from "../page-parts";
import { PeopleList } from "./people-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await leavePageTitle("people") };
}

/** Spec 377: the days left of everyone, for the HR Officer. */
export default async function LeavePeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string | string[] }>;
}) {
  const search = await searchParams;
  const { locale, overview, read } = await openLeavePage();
  const people = await read<LeavePeople>(
    overview.data?.handlesDays ? `${LEAVE_PATH}/people${leaveYearQuery(search.year)}` : null,
  );
  return (
    <LeaveFrame failed={people} locale={locale} overview={overview} tab="people">
      {people.data ? <PeopleList data={people.data} locale={locale} /> : null}
    </LeaveFrame>
  );
}

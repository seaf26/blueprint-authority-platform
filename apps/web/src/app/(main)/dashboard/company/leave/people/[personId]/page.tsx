import type { Metadata } from "next";

import type { LeavePerson } from "@/lib/company/leave";
import { personJob, personName } from "@/lib/company/people";
import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import { leavePersonPath, leaveYearQuery } from "@/server/company-leave";

import { LeaveFrame, leavePageTitle, openLeavePage } from "../../page-parts";
import { PersonWorkspace } from "./person-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await leavePageTitle("people") };
}

type Props = { params: Promise<{ personId: string }>; searchParams: Promise<{ year?: string | string[] }> };

/** Spec 377: one person's days with every correction, and who answers their requests. */
export default async function LeavePersonPage({ params, searchParams }: Props) {
  const [{ personId }, search] = await Promise.all([params, searchParams]);
  const { locale, overview, read } = await openLeavePage();
  const path = leavePersonPath(personId);
  const person = await read<LeavePerson>(overview.data && path ? `${path}${leaveYearQuery(search.year)}` : null);
  const copy = companyLeaveCopy[locale];
  const name = person.data ? <bdi>{personName(person.data.person, locale)}</bdi> : copy.peopleTab;
  return (
    <LeaveFrame
      failed={person}
      heading={{
        title: name,
        description: person.data ? <bdi>{personJob(person.data.person, locale)}</bdi> : undefined,
        crumb: copy.title,
      }}
      locale={locale}
      overview={overview}
      tab="people"
    >
      {person.data && overview.data ? (
        <PersonWorkspace key={person.data.year} initial={person.data} isHr={overview.data.isHr} locale={locale} />
      ) : null}
    </LeaveFrame>
  );
}

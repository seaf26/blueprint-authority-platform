import type { Metadata } from "next";

import { OVERTIME_PAGE, type OvertimeRequest } from "@/lib/company/overtime";
import { personJob, personName } from "@/lib/company/people";
import { companyOvertimeCopy } from "@/lib/i18n/company-overtime-copy";
import { type OvertimeRequestContext, overtimeRequestPath } from "@/server/company-overtime";

import { OvertimeFrame, openOvertimePage, overtimePageTitle } from "../../page-parts";
import { RequestWorkspace } from "./request-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await overtimePageTitle("overtime") };
}

/** Spec 378: one entry of overtime, for the person, their manager, HR and the directors. */
export default async function OvertimeRequestPage({ params }: OvertimeRequestContext) {
  const { requestId } = await params;
  const { locale, overview, read } = await openOvertimePage();
  const request = await read<OvertimeRequest>(overtimeRequestPath(requestId));
  const copy = companyOvertimeCopy[locale];
  const theirs = request.data && !request.data.isMe ? request.data.person : null;
  return (
    <OvertimeFrame
      heading={{
        title: theirs ? (
          <bdi>{copy.requestOf.replace("{person}", () => personName(theirs, locale))}</bdi>
        ) : (
          copy.myOvertime
        ),
        description: theirs ? <bdi>{personJob(theirs, locale)}</bdi> : undefined,
        crumb: copy.request,
        parent: { label: copy.title, href: OVERTIME_PAGE },
      }}
      locale={locale}
      needed={[request]}
      overview={overview}
      tab="overtime"
    >
      {request.data ? <RequestWorkspace initial={request.data} locale={locale} /> : null}
    </OvertimeFrame>
  );
}

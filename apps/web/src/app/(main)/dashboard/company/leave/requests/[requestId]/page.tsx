import type { Metadata } from "next";

import type { LeaveRequest } from "@/lib/company/leave";
import { personJob, personName } from "@/lib/company/people";
import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import { type LeaveRequestContext, leaveRequestPath } from "@/server/company-leave";

import { LeaveFrame, leavePageTitle, openLeavePage } from "../../page-parts";
import { RequestWorkspace } from "./request-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await leavePageTitle("leave") };
}

/** Spec 377: one request, as much of it as this reader may know. */
export default async function LeaveRequestPage({ params }: LeaveRequestContext) {
  const { requestId } = await params;
  const { locale, overview, read } = await openLeavePage();
  const request = await read<LeaveRequest>(overview.data ? leaveRequestPath(requestId) : null);
  const copy = companyLeaveCopy[locale];
  const theirs = request.data && !request.data.isMe ? request.data.person : null;
  return (
    <LeaveFrame
      failed={request}
      heading={{
        title: theirs ? (
          <bdi>{copy.requestOf.replace("{person}", () => personName(theirs, locale))}</bdi>
        ) : (
          copy.request
        ),
        description: theirs ? <bdi>{personJob(theirs, locale)}</bdi> : undefined,
        crumb: copy.request,
      }}
      locale={locale}
      overview={overview}
      tab="leave"
    >
      {request.data ? <RequestWorkspace initial={request.data} locale={locale} /> : null}
    </LeaveFrame>
  );
}

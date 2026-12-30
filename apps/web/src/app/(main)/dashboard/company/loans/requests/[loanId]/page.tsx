import type { Metadata } from "next";

import { LOANS_PAGE, type Loan } from "@/lib/company/loans";
import { personJob, personName } from "@/lib/company/people";
import { companyLoansCopy } from "@/lib/i18n/company-loans-copy";
import { type LoanContext, loanPath } from "@/server/company-loans";

import { LoanFrame, loanPageTitle, openLoanPage } from "../../page-parts";
import { LoanWorkspace } from "./loan-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await loanPageTitle("loans") };
}

/** Spec 379: one loan, for the person, HR, the directors and whoever records the money. */
export default async function LoanPage({ params }: LoanContext) {
  const { loanId } = await params;
  const { locale, overview, read } = await openLoanPage();
  const loan = await read<Loan>(loanPath(loanId));
  const copy = companyLoansCopy[locale];
  const theirs = loan.data && !loan.data.isMe ? loan.data.person : null;
  return (
    <LoanFrame
      heading={{
        title: theirs ? <bdi>{copy.requestOf.replace("{person}", () => personName(theirs, locale))}</bdi> : copy.myLoan,
        description: theirs ? <bdi>{personJob(theirs, locale)}</bdi> : undefined,
        crumb: copy.request,
        parent: { label: copy.title, href: LOANS_PAGE },
      }}
      locale={locale}
      needed={[loan]}
      overview={overview}
      tab="loans"
    >
      {loan.data ? <LoanWorkspace initial={loan.data} locale={locale} /> : null}
    </LoanFrame>
  );
}

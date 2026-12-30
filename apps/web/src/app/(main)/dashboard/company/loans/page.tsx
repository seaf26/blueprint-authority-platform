import type { Metadata } from "next";

import { LoansWorkspace } from "./loans-workspace";
import { LoanFrame, loanPageTitle, openLoanPage } from "./page-parts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await loanPageTitle("loans") };
}

/** Spec 379: loans and salary advances of the company's own people. A record; no money moves here. */
export default async function LoansPage() {
  const { locale, overview } = await openLoanPage();
  return (
    <LoanFrame locale={locale} overview={overview} tab="loans">
      {overview.data ? <LoansWorkspace locale={locale} overview={overview.data} /> : null}
    </LoanFrame>
  );
}

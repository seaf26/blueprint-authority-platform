import type { Metadata } from "next";

import type { LoanRules } from "@/lib/company/loans";
import { LOANS_PATH } from "@/server/company-loans";

import { LoanFrame, loanPageTitle, openLoanPage } from "../page-parts";
import { RulesWorkspace } from "./rules-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await loanPageTitle("rules") };
}

/** Spec 379: the most that may be taken from a salary in a month. HR enters it, a director confirms it. */
export default async function LoanRulesPage() {
  const { locale, overview, read } = await openLoanPage();
  const rules = await read<LoanRules>(`${LOANS_PATH}/rules`);
  return (
    <LoanFrame locale={locale} needed={[rules]} overview={overview} tab="rules">
      {rules.data ? <RulesWorkspace initial={rules.data} locale={locale} /> : null}
    </LoanFrame>
  );
}

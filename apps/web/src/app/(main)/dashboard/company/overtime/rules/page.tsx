import type { Metadata } from "next";

import type { OvertimeRules } from "@/lib/company/overtime";
import { OVERTIME_PATH } from "@/server/company-overtime";

import { OvertimeFrame, openOvertimePage, overtimePageTitle } from "../page-parts";
import { RulesWorkspace } from "./rules-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await overtimePageTitle("rules") };
}

/** Spec 378: the company's own overtime rules. HR enters, a director confirms; the app supplies none. */
export default async function OvertimeRulesPage() {
  const { locale, overview, read } = await openOvertimePage();
  const rules = await read<OvertimeRules>(`${OVERTIME_PATH}/rules`);
  return (
    <OvertimeFrame locale={locale} needed={[rules]} overview={overview} tab="rules">
      {rules.data ? <RulesWorkspace initial={rules.data} locale={locale} /> : null}
    </OvertimeFrame>
  );
}

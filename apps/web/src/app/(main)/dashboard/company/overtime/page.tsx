import type { Metadata } from "next";

import { OvertimeWorkspace } from "./overtime-workspace";
import { OvertimeFrame, openOvertimePage, overtimePageTitle } from "./page-parts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await overtimePageTitle("overtime") };
}

/** Spec 378: a person's own overtime, and what waits for their answer. */
export default async function OvertimePage() {
  const { locale, overview } = await openOvertimePage();
  return (
    <OvertimeFrame locale={locale} overview={overview} tab="overtime">
      {overview.data ? <OvertimeWorkspace locale={locale} overview={overview.data} /> : null}
    </OvertimeFrame>
  );
}

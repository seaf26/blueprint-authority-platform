import type { Metadata } from "next";

import { LeaveWorkspace } from "./leave-workspace";
import { LeaveFrame, leavePageTitle, openLeavePage } from "./page-parts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await leavePageTitle("leave") };
}

/** Spec 377: a person's own leave and days, and what waits for their answer. */
export default async function LeavePage() {
  const { locale, overview } = await openLeavePage();
  return (
    <LeaveFrame failed={null} locale={locale} overview={overview} tab="leave">
      {overview.data ? <LeaveWorkspace locale={locale} overview={overview.data} /> : null}
    </LeaveFrame>
  );
}

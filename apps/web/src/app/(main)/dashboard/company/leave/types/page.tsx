import type { Metadata } from "next";

import type { LeaveTypes } from "@/lib/company/leave";
import { LEAVE_PATH } from "@/server/company-leave";

import { LeaveFrame, leavePageTitle, openLeavePage } from "../page-parts";
import { TypesWorkspace } from "./types-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await leavePageTitle("types") };
}

/** Spec 377: the company's own leave types. HR enters, a director confirms; the app supplies none. */
export default async function LeaveTypesPage() {
  const { locale, overview, read } = await openLeavePage();
  const types = await read<LeaveTypes>(overview.data ? `${LEAVE_PATH}/types` : null);
  return (
    <LeaveFrame failed={types} locale={locale} overview={overview} tab="types">
      {types.data ? <TypesWorkspace initial={types.data} locale={locale} /> : null}
    </LeaveFrame>
  );
}

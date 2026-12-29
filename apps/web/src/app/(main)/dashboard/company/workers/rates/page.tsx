import type { Metadata } from "next";

import type { WorkersRates } from "@/lib/company/workers";
import { WORKERS_PATH } from "@/server/company-workers";

import { openWorkersPage, WorkersFrame, workersPageTitle } from "../page-parts";
import { RatesWorkspace } from "./rates-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await workersPageTitle("rates") };
}

/** Spec 373: the day rate of each trade. The server refuses it to everyone who may not see wages. */
export default async function DailyWorkersRatesPage() {
  const { locale, overview, read } = await openWorkersPage();
  const rates = overview.data?.seesRates ? (await read<WorkersRates>(`${WORKERS_PATH}/rates`)).data : null;
  return (
    <WorkersFrame failed={rates === null} locale={locale} overview={overview} tab="rates">
      {overview.data && rates ? <RatesWorkspace locale={locale} overview={overview.data} rates={rates} /> : null}
    </WorkersFrame>
  );
}

import type { Metadata } from "next";

import type { WorkersDay } from "@/lib/company/workers";
import { isDay } from "@/server/company-attendance";
import { workersDayPath } from "@/server/company-workers";

import { DayWorkspace } from "./day-workspace";
import { openWorkersPage, WorkersFrame, type WorkersSearch, workersPageTitle } from "./page-parts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await workersPageTitle("day") };
}

/** Spec 373: one site on one day: who came, how many of each subcontractor, and the approval. */
export default async function DailyWorkersPage({ searchParams }: { searchParams: Promise<WorkersSearch> }) {
  const search = await searchParams;
  const { locale, overview, read } = await openWorkersPage();
  const places = overview.data?.places ?? [];
  // An address naming another site, or a day still to come, opens the first site today.
  const place = places.find(({ id }) => id === search.place) ?? places[0];
  const today = overview.data?.today ?? "";
  const day = isDay(search.day) && search.day <= today ? search.day : today;
  const path = place ? workersDayPath(place.id, day) : null;
  const sheet = path ? (await read<WorkersDay>(path)).data : null;

  return (
    <WorkersFrame
      day={day}
      failed={Boolean(place) && sheet === null}
      locale={locale}
      overview={overview}
      place={place?.id}
      tab="day"
    >
      {overview.data && sheet ? <DayWorkspace locale={locale} overview={overview.data} sheet={sheet} /> : null}
    </WorkersFrame>
  );
}

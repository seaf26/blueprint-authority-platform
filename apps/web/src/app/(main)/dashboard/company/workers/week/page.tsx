import type { Metadata } from "next";

import type { WorkersWeek } from "@/lib/company/workers";
import { isDay } from "@/server/company-attendance";
import { workersWeekPath } from "@/server/company-workers";

import { openWorkersPage, WorkersFrame, type WorkersSearch, workersPageTitle } from "../page-parts";
import { WeekWorkspace } from "./week-workspace";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await workersPageTitle("week") };
}

/** Spec 373: seven days from Saturday to Friday: who came on which day, and people by trade. */
export default async function DailyWorkersWeekPage({ searchParams }: { searchParams: Promise<WorkersSearch> }) {
  const search = await searchParams;
  const { locale, overview, read } = await openWorkersPage();
  const places = overview.data?.places ?? [];
  const place = search.place === "all" && places.length > 1 ? "all" : places.find(({ id }) => id === search.place)?.id;
  const shown = place ?? places[0]?.id;
  const today = overview.data?.today ?? "";
  const day = isDay(search.day) && search.day <= today ? search.day : today;
  const path = shown ? workersWeekPath(shown, day) : null;
  const week = path ? (await read<WorkersWeek>(path)).data : null;

  return (
    <WorkersFrame
      day={day}
      failed={Boolean(shown) && week === null}
      locale={locale}
      overview={overview}
      place={shown}
      tab="week"
    >
      {overview.data && week && shown ? (
        <WeekWorkspace locale={locale} overview={overview.data} place={shown} week={week} />
      ) : null}
    </WorkersFrame>
  );
}

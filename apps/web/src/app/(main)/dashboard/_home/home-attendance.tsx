import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { type AttendanceOverview, dayPage } from "@/lib/company/attendance";
import { dayText } from "@/lib/company/people";
import { amountText, companyAttendanceCopy } from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Null while HR is off, for people with no attendance, and when it cannot be read: Home then shows nothing. */
export async function loadHomeAttendance(handle: string): Promise<AttendanceOverview | null> {
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/attendance");
  return result.status === "ok" ? (result.data as AttendanceOverview) : null;
}

/** Spec 371: on Home only while something is left to do: press "I am in", or close a day that is over. */
export function HomeAttendance({
  overview,
  locale,
}: {
  readonly overview: AttendanceOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyAttendanceCopy[locale];
  const press = overview.me?.canPress === true && overview.me.mark === null && !overview.me.onLeave;
  const open = overview.places.filter((place) => place.canClose && place.waitingDays.length > 0);
  if (!press && open.length === 0) return null;
  return (
    <section
      aria-labelledby="home-attendance"
      className="bg-card flex min-w-0 flex-col items-start gap-3 rounded-xl border p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold" id="home-attendance">
        {copy.title}
      </h2>
      {press ? (
        <Link
          className={buttonVariants({ className: "min-h-11" })}
          href="/dashboard/company/attendance"
          prefetch={false}
        >
          {copy.homePress}
        </Link>
      ) : null}
      <ul className="grid gap-2 empty:hidden">
        {open.map((place) => (
          <li key={place.id}>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
              href={dayPage(place.id, place.waitingDays[0])}
              prefetch={false}
            >
              <bdi>
                {place.label === null ? copy.office : oneLanguage(place.label, locale)}:{" "}
                {place.waitingDays.length === 1
                  ? `${copy.notClosed} (${dayText(place.waitingDays[0], locale)})`
                  : amountText(copy.homeOpen, place.waitingDays.length, locale)}
              </bdi>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

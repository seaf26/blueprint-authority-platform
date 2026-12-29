import Link from "next/link";

import { WORKERS_PAGE, type WorkersOverview, workersDayPage } from "@/lib/company/workers";
import { amountText } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Null for people with no daily workers to see, and when it cannot be read: Home then shows nothing. */
export async function loadHomeWorkers(handle: string): Promise<WorkersOverview | null> {
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/workers");
  return result.status === "ok" ? (result.data as WorkersOverview) : null;
}

/** Spec 373: on Home only while something is left to do: tick today, correct, approve a day, or decide on a rate. */
export function HomeWorkers({
  overview,
  locale,
}: {
  readonly overview: WorkersOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyWorkersCopy[locale];
  const rows = overview.places.flatMap((place) => {
    const site = oneLanguage(place.label, locale);
    return [
      ...(place.canTick && place.returnedDays.length > 0
        ? [
            {
              key: `${place.id}/returned`,
              href: workersDayPage(place.id, place.returnedDays[0]),
              text: `${site}: ${amountText(copy.homeReturned, place.returnedDays.length, locale)}`,
            },
          ]
        : []),
      ...(place.canTick && place.workers > 0 && !place.startedToday
        ? [
            {
              key: `${place.id}/tick`,
              href: workersDayPage(place.id, overview.today),
              text: `${site}: ${copy.homeTick}`,
            },
          ]
        : []),
      // HR may approve in the Site Manager's place, but is not reminded of every site here: the bell does that.
      ...(place.canApprove && !overview.isHr && place.waitingDays.length > 0
        ? [
            {
              key: `${place.id}/approve`,
              href: workersDayPage(place.id, place.waitingDays[0]),
              text: `${site}: ${amountText(copy.homeApprove, place.waitingDays.length, locale)}`,
            },
          ]
        : []),
    ];
  });
  if (overview.waitingRates > 0)
    rows.push({
      key: "rates",
      href: `${WORKERS_PAGE}/rates`,
      text: amountText(copy.homeRates, overview.waitingRates, locale),
    });
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby="home-workers"
      className="bg-card flex min-w-0 flex-col items-start gap-3 rounded-xl border p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold" id="home-workers">
        {copy.title}
      </h2>
      <ul className="grid gap-2">
        {rows.map(({ key, href, text }) => (
          <li key={key}>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
              href={href}
              prefetch={false}
            >
              <bdi>{text}</bdi>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

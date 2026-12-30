import Link from "next/link";

import { OVERTIME_PAGE, type OvertimeOverview, overtimeMonthPage, overtimeRequestPage } from "@/lib/company/overtime";
import { amountText } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { OVERTIME_PATH } from "@/server/company-overtime";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Null while HR is off, for people with no overtime to see, and when it cannot be read: Home then shows nothing. */
export async function loadHomeOvertime(handle: string): Promise<OvertimeOverview | null> {
  const result = await onboardingSessionRequest(handle, "GET", OVERTIME_PATH);
  return result.status === "ok" ? (result.data as OvertimeOverview) : null;
}

/** Spec 378: on Home only while something waits for this person. No line names who asked. */
export function HomeOvertime({
  overview,
  locale,
}: {
  readonly overview: OvertimeOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const only = (requests: OvertimeOverview["toAgree"]) =>
    requests.length === 1 ? overtimeRequestPage(requests[0].id) : OVERTIME_PAGE;
  const ready = overview.toCheck.filter((entry) => entry.ready > 0);
  const totals = ready.reduce((sum, entry) => sum + entry.ready, 0);
  const rows = [
    ...(overview.toAgree.length > 0
      ? [{ href: only(overview.toAgree), text: amountText(copy.homeAgree, overview.toAgree.length, locale) }]
      : []),
    ...(overview.toAnswer.length > 0
      ? [{ href: only(overview.toAnswer), text: amountText(copy.homeExtra, overview.toAnswer.length, locale) }]
      : []),
    ...(overview.rulesWait ? [{ href: `${OVERTIME_PAGE}/rules`, text: copy.homeRules }] : []),
    ...(totals > 0
      ? [
          {
            href: ready.length === 1 ? overtimeMonthPage(ready[0].month) : OVERTIME_PAGE,
            text: amountText(copy.homeMonth, totals, locale),
          },
        ]
      : []),
  ];
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby="home-overtime"
      className="bg-card flex min-w-0 flex-col items-start gap-3 rounded-xl border p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold" id="home-overtime">
        {copy.title}
      </h2>
      <ul className="grid gap-2">
        {rows.map(({ href, text }) => (
          <li key={text}>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
              href={href}
              prefetch={false}
            >
              {text}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

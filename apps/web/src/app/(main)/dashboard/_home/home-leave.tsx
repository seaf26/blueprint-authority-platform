import Link from "next/link";

import { LEAVE_PAGE, type LeaveOverview, requestPage } from "@/lib/company/leave";
import { amountText } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Null while HR is off, for people with no leave to see, and when it cannot be read: Home then shows nothing. */
export async function loadHomeLeave(handle: string): Promise<LeaveOverview | null> {
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/leave");
  return result.status === "ok" ? (result.data as LeaveOverview) : null;
}

/** Spec 377: on Home only while something waits for this person. No line names who asked. */
export function HomeLeave({
  overview,
  locale,
}: {
  readonly overview: LeaveOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyLeaveCopy[locale];
  const row = (key: string, words: { one: string; many: string }, count: number, href: string) =>
    count > 0 ? [{ key, href, text: amountText(words, count, locale) }] : [];
  const only = (requests: LeaveOverview["toAgree"]) =>
    requests.length === 1 ? requestPage(requests[0].id) : LEAVE_PAGE;
  const rows = [
    ...row("agree", copy.homeAgree, overview.toAgree.length, only(overview.toAgree)),
    ...row("confirm", copy.homeConfirm, overview.toConfirm.length, only(overview.toConfirm)),
    ...row("types", copy.homeTypes, overview.typesWaiting, `${LEAVE_PAGE}/types`),
  ];
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby="home-leave"
      className="bg-card flex min-w-0 flex-col items-start gap-3 rounded-xl border p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold" id="home-leave">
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
              {text}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

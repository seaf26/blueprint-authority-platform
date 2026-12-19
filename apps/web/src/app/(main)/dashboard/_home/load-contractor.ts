import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { myTenderRegistrations, tenderOpportunities } from "@/server/auth/bff";

import type { HomeGroup } from "../role-home.mjs";
import { dueStatus, sortByDue } from "../role-home.mjs";

const TIME_ZONE = "Africa/Cairo";

/** What is waiting on a contractor, from the two cross-project tender lists. Each list degrades on its own. */
export async function loadContractorGroups(handle: string, locale: DashboardLocale, now: number): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].groups;
  const [registrations, opportunities] = await Promise.all([
    myTenderRegistrations(handle),
    tenderOpportunities(handle),
  ]);
  const when = (value: string | null | undefined) => (value ? formatProjectDateTime(value, locale, TIME_ZONE) : "—");

  const deadlines: HomeGroup =
    registrations.status === "ready"
      ? {
          id: "tender-deadlines",
          title: copy.tenderDeadlines.title,
          items: sortByDue(
            // The initial deadline is for prequalification, which the bid team does not do.
            registrations.registrations.filter((registration) => !registration.bidTeamOnly).map((registration) => ({
              id: registration.tenderId,
              title: registration.packageNumber,
              context: interpolate(copy.tenderDeadlines.context, { date: when(registration.initialDeadline) }),
              href: `/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/prequalification`,
              status: dueStatus(registration.initialDeadline, now),
              due: registration.initialDeadline ?? null,
            })),
          ),
        }
      : {
          id: "tender-deadlines",
          title: copy.tenderDeadlines.title,
          items: [],
          unavailable: registrations.status !== "denied",
        };

  const open: HomeGroup =
    opportunities.status === "ready"
      ? {
          id: "open-tenders",
          title: copy.openTenders.title,
          items: sortByDue(
            opportunities.opportunities
              .filter((opportunity) => opportunity.canRegister && !opportunity.registered)
              .map((opportunity) => ({
                id: opportunity.tenderId,
                title: `${opportunity.packageNumber} · ${opportunity.projectLabel}`,
                context: interpolate(copy.openTenders.context, { date: when(opportunity.initialDeadline) }),
                href: "/dashboard/tenders/browse",
                status: dueStatus(opportunity.initialDeadline, now),
                due: opportunity.initialDeadline ?? null,
              })),
          ),
        }
      : {
          id: "open-tenders",
          title: copy.openTenders.title,
          items: [],
          unavailable: opportunities.status !== "denied",
        };

  return [deadlines, open];
}

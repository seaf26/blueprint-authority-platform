import Link from "next/link";

import { cn } from "cn";

import { equipmentCopy } from "@/lib/company/equipment";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const PAGES = {
  machines: "/dashboard/company/equipment",
  bookings: "/dashboard/company/equipment/bookings",
  hours: "/dashboard/company/equipment/hours",
} as const;

/** The pages of Equipment (spec 375). Hours is left out for people who have none to read. */
export function EquipmentTabs({
  locale,
  here,
  seesHours,
}: {
  locale: DashboardLocale;
  here: keyof typeof PAGES;
  seesHours: boolean;
}) {
  const copy = equipmentCopy[locale];
  const pages = (Object.keys(PAGES) as (keyof typeof PAGES)[]).filter((page) => page !== "hours" || seesHours);
  return (
    <nav aria-label={copy.tabsLabel} className="flex gap-1 border-b">
      {pages.map((page) => (
        <Link
          key={page}
          href={PAGES[page]}
          prefetch={false}
          aria-current={page === here ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm",
            page === here
              ? "border-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground border-transparent",
          )}
        >
          {copy.tabs[page]}
        </Link>
      ))}
    </nav>
  );
}

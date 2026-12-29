import Link from "next/link";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { hoursCopy } from "@/lib/company/equipment-hours";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const shift = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};

/** One month back or forward, never past this month. */
export function MonthNav({
  locale,
  month,
  last,
  anchor = "",
}: {
  locale: DashboardLocale;
  month: string;
  last: string;
  /** The part of the page the month belongs to, so the next one opens in the same place. */
  anchor?: string;
}) {
  const copy = hoursCopy[locale];
  const name = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
  return (
    <nav aria-label={copy.month} className="flex items-center gap-2">
      <Button asChild size="sm" variant="outline">
        <Link href={`?month=${shift(month, -1)}${anchor}`} aria-label={copy.before} prefetch={false}>
          <ChevronLeft aria-hidden className="rtl:rotate-180" />
        </Link>
      </Button>
      <h2 className="min-w-36 text-center text-lg font-semibold">{name}</h2>
      {month < last ? (
        <Button asChild size="sm" variant="outline">
          <Link href={`?month=${shift(month, 1)}${anchor}`} aria-label={copy.after} prefetch={false}>
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Link>
        </Button>
      ) : null}
    </nav>
  );
}

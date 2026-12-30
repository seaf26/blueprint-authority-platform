import Link from "next/link";

import { cn } from "cn";

import { buttonVariants } from "@/components/ui/button";
import { yearText } from "@/lib/company/leave";
import { companyLeaveCopy } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { tapClass } from "../../people/form-parts";

/** Last year, this year and next year: the years whose days can be opened. */
export function YearLinks({
  year,
  thisYear,
  locale,
  href,
}: {
  readonly year: number;
  readonly thisYear: number;
  readonly locale: DashboardLocale;
  readonly href: (year: number) => string;
}) {
  return (
    <nav aria-label={companyLeaveCopy[locale].year} className="flex flex-wrap gap-2">
      {[thisYear - 1, thisYear, thisYear + 1].map((option) => (
        <Link
          key={option}
          aria-current={option === year ? "page" : undefined}
          className={cn(buttonVariants({ variant: option === year ? "default" : "outline" }), tapClass)}
          href={href(option)}
          prefetch={false}
        >
          {yearText(option, locale)}
        </Link>
      ))}
    </nav>
  );
}

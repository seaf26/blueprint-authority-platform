import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { buttonVariants } from "@/components/ui/button";
import { monthText, type OvertimeMonth, overtimePersonPage } from "@/lib/company/overtime";
import { personJob, personName } from "@/lib/company/people";
import { companyOvertimeCopy } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { tapClass } from "../../../people/form-parts";
import { CheckState, TotalsList } from "../month-parts";

/** One card a person. A total is checked on the person's own page, beside the days it is made of. */
export function MonthList({ data, locale }: { readonly data: OvertimeMonth; readonly locale: DashboardLocale }) {
  const copy = companyOvertimeCopy[locale];
  return (
    <PageSection title={monthText(data.month, locale)}>
      <div className="grid gap-4">
        {data.people.length === 0 ? (
          <p className="text-sm">{copy.monthEmpty}</p>
        ) : (
          <p className="text-muted-foreground text-sm">{data.hasEnded ? copy.monthHint : copy.monthNotEnded}</p>
        )}
        <ul className="grid gap-3 md:grid-cols-2 empty:hidden">
          {data.people.map((line) => {
            const name = personName(line.person, locale);
            return (
              <li key={line.person.id} className="grid content-start gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words">
                    <bdi>{name}</bdi>
                  </p>
                  <p className="text-muted-foreground text-xs">
                    <bdi>{personJob(line.person, locale)}</bdi>
                  </p>
                </div>
                <TotalsList locale={locale} totals={line.totals} />
                <CheckState line={line} locale={locale} most={data.most} />
                <Link
                  aria-label={`${copy.open}: ${name}`}
                  className={buttonVariants({
                    variant: line.mayCheck ? "default" : "outline",
                    className: `${tapClass} w-fit`,
                  })}
                  href={overtimePersonPage(data.month, line.person.id)}
                  prefetch={false}
                >
                  {copy.open}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </PageSection>
  );
}

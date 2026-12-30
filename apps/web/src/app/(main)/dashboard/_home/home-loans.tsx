import Link from "next/link";

import { LOANS_PAGE, type LoanBrief, type LoanOverview, loanPage } from "@/lib/company/loans";
import { amountText } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { LOANS_PATH } from "@/server/company-loans";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Null while HR is off, for people with no part in loans, and when it cannot be read: Home then shows nothing. */
export async function loadHomeLoans(handle: string): Promise<LoanOverview | null> {
  const result = await onboardingSessionRequest(handle, "GET", LOANS_PATH);
  return result.status === "ok" ? (result.data as LoanOverview) : null;
}

/** Spec 379: on Home only while something waits for this person. No line holds a name or an amount. */
export function HomeLoans({ overview, locale }: { readonly overview: LoanOverview; readonly locale: DashboardLocale }) {
  const copy = companyLoansCopy[locale];
  const row = (loans: readonly LoanBrief[], words: { one: string; many: string }) =>
    loans.length === 0
      ? []
      : [
          {
            href: loans.length === 1 ? loanPage(loans[0].id) : LOANS_PAGE,
            text: amountText(words, loans.length, locale),
          },
        ];
  const rows = [
    ...row(overview.toCheck, copy.homeCheck),
    ...row(overview.toApprove, copy.homeApprove),
    ...row(overview.toPay, copy.homePay),
    ...row(overview.toRecord, copy.homeRecord),
    ...(overview.rulesWait ? [{ href: `${LOANS_PAGE}/rules`, text: copy.homeRules }] : []),
  ];
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby="home-loans"
      className="bg-card flex min-w-0 flex-col items-start gap-3 rounded-xl border p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold" id="home-loans">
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

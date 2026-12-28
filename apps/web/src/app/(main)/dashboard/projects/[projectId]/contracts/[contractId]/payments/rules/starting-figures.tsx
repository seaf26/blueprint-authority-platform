import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import type { StartingFigures } from "@/lib/payment-rule-changes.mjs";

import { Line } from "../advance/money-lines";

/** Where a contract stood when its payment rules started, or stands now (spec 363, section 7). */
export function StartingFiguresList({
  locale,
  figures,
  currency,
}: {
  locale: DashboardLocale;
  figures: StartingFigures;
  currency: string | null;
}) {
  const copy = paymentRuleChangeCopy[locale];
  const money = (minor: number) => formatMoneyMinor(minor, currency, locale);
  return (
    <dl className="max-w-xl divide-y text-sm">
      <Line label={copy.work}>{money(figures.work_minor)}</Line>
      <Line label={copy.advancePaid}>{money(figures.advance_paid_minor)}</Line>
      <Line label={copy.recovered}>{money(figures.advance_recovered_minor)}</Line>
      <Line label={copy.held}>{money(figures.retention_held_minor)}</Line>
    </dl>
  );
}

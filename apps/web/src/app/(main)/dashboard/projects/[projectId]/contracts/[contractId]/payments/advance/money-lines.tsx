import type { PaymentDue } from "@/lib/contract-payments.mjs";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** What approving a payment comes to: the amount itself, then the VAT and deductions, then what is paid. */
export function DueLines({
  locale,
  due,
  money,
  label,
  hint,
}: {
  locale: DashboardLocale;
  due: PaymentDue;
  money: (minor: number) => string;
  label: string;
  hint?: string;
}) {
  const copy = contractPaymentCopy[locale];
  return (
    <dl className="max-w-xl divide-y text-sm">
      <Line label={label} hint={hint}>
        {money(due.base_minor)}
      </Line>
      {due.vat_minor !== 0 ? <Line label={copy.vat}>{money(due.vat_minor)}</Line> : null}
      {due.deductions
        .filter((deduction) => deduction.minor !== 0)
        .map((deduction) => (
          <Line key={deduction.name_en} label={locale === "ar" ? deduction.name_ar : deduction.name_en}>
            {money(-deduction.minor)}
          </Line>
        ))}
      <Line label={copy.toPay} strong>
        {money(due.to_pay_minor)}
      </Line>
    </dl>
  );
}

export function Line({
  label,
  hint,
  strong,
  children,
}: {
  label: string;
  hint?: string;
  strong?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className={strong ? "font-semibold" : "text-muted-foreground"}>
        {label}
        {hint ? <span className="block text-muted-foreground text-xs">{hint}</span> : null}
      </dt>
      <dd className={strong ? "whitespace-nowrap font-semibold tabular-nums" : "whitespace-nowrap tabular-nums"}>
        <bdi dir="ltr">{children}</bdi>
      </dd>
    </div>
  );
}

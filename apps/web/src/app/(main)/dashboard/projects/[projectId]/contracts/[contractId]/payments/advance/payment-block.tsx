import type { ContractPayment } from "@/lib/contract-payments.mjs";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { formatProjectDate } from "@/lib/i18n/project-date";

import { ConfirmReceipt, TransferForm } from "./contract-payment-forms";

/** One approved advance, return of retention or settlement: what was paid, each bank transfer, and the next step for this reader. */
export function PaymentBlock({
  locale,
  timeZone,
  contractId,
  currency,
  payment,
}: {
  locale: DashboardLocale;
  timeZone: string;
  contractId: string;
  currency: string | null;
  payment: ContractPayment;
}) {
  const copy = contractPaymentCopy[locale];
  const money = (minor: number) => formatMoneyMinor(minor, currency, locale);
  const date = (value: string) => formatProjectDate(value, locale, timeZone);
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const file = (id: string) =>
    `/api/contracts/${encodeURIComponent(contractId)}/contract-payments/files/${encodeURIComponent(id)}/content`;
  const { amount_minor: amount, paid_minor: paid } = payment;
  const left = typeof amount === "number" && typeof paid === "number" ? Math.max(0, amount - paid) : null;

  return (
    <div id={`payment-${payment.id}`} tabIndex={-1} className="scroll-mt-20 space-y-4 text-sm">
      {typeof amount === "number" && left !== null ? (
        <dl className="grid gap-3 sm:grid-cols-3">
          <Figure label={copy.toPay}>{money(amount)}</Figure>
          <Figure label={copy.paid}>{money(paid ?? 0)}</Figure>
          <Figure label={copy.left}>{money(left)}</Figure>
        </dl>
      ) : null}
      <p className="text-muted-foreground">
        {interpolate(copy.approvedOn, { date: date(payment.approved_at) })}
        {payment.guarantee_file_version_id ? (
          <>
            {" · "}
            <a
              className="text-primary underline underline-offset-4"
              href={file(payment.guarantee_file_version_id)}
              target="_blank"
              rel="noreferrer"
            >
              {copy.openGuarantee}
            </a>
          </>
        ) : null}
      </p>
      {payment.reason ? (
        <div>
          <p className="text-muted-foreground text-xs">{copy.reason}</p>
          <p className="whitespace-pre-wrap" dir="auto">
            {payment.reason}
          </p>
        </div>
      ) : null}
      <div>
        <h4 className="font-medium">{copy.transfersTitle}</h4>
        {payment.transfers.length === 0 ? <p className="text-muted-foreground">{copy.noTransfers}</p> : null}
        <ul className="divide-y">
          {payment.transfers.map((transfer) => (
            <li key={transfer.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0 space-y-1">
                <p>{interpolate(copy.transferOn, { date: date(transfer.transferred_at) })}</p>
                {transfer.transfer_reference ? (
                  <p className="text-muted-foreground text-xs">
                    {copy.reference}: <bdi dir="ltr">{transfer.transfer_reference}</bdi>
                  </p>
                ) : null}
                {transfer.evidence_file_version_ids?.length ? (
                  <p className="flex flex-wrap gap-x-3 text-xs">
                    {transfer.evidence_file_version_ids.map((id, index) => (
                      <a
                        key={id}
                        className="text-primary underline underline-offset-4"
                        href={file(id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {interpolate(copy.openProof, { number: number.format(index + 1) })}
                      </a>
                    ))}
                  </p>
                ) : null}
                <p className="text-muted-foreground text-xs">
                  {transfer.received_at
                    ? interpolate(copy.receivedOn, { date: date(transfer.received_at) })
                    : copy.notReceived}
                </p>
              </div>
              <div className="space-y-2 sm:text-end">
                {typeof transfer.amount_minor === "number" ? (
                  <p className="font-medium tabular-nums">
                    <bdi dir="ltr">{money(transfer.amount_minor)}</bdi>
                  </p>
                ) : null}
                {transfer.can_confirm_receipt ? (
                  <ConfirmReceipt locale={locale} contractId={contractId} transferId={transfer.id} />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {payment.can_record_transfer && left !== null && left > 0 && currency ? (
        <TransferForm
          // A saved transfer changes what is left, and the form starts again from it.
          key={left}
          locale={locale}
          contractId={contractId}
          paymentId={payment.id}
          leftMinor={left}
          currency={currency}
        />
      ) : null}
    </div>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-semibold text-base tabular-nums">
        <bdi dir="ltr">{children}</bdi>
      </dd>
    </div>
  );
}

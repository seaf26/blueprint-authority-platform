"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { ACCOUNTING_PATH, type BillList, day } from "@/lib/company/accounting";
import { accountingCopy } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { Money, placeLabel, tall } from "../accounting-parts";
import { BillForm } from "./bill-form";
import { BillStatus } from "./bill-status";

export function BillsBoard({ locale, data }: { locale: DashboardLocale; data: BillList }) {
  const copy = accountingCopy[locale];
  const words = copy.bills;
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const open = data.bills.filter(
    (bill) => bill.state !== "cancelled" && !(bill.state === "approved" && bill.leftMinor === 0),
  );
  const shown = all || open.length === 0 ? data.bills : open;

  if (adding) {
    return (
      <PageSection title={words.add}>
        <BillForm
          locale={locale}
          list={data}
          bill={null}
          onDone={(id) => (id ? router.push(`${ACCOUNTING_PATH}/bills/${id}`) : setAdding(false))}
        />
      </PageSection>
    );
  }
  const add = data.canEnter ? (
    <Button className={tall} onClick={() => setAdding(true)}>
      {words.add}
    </Button>
  ) : null;
  if (data.bills.length === 0) {
    return <EmptyState title={words.none} description={data.canEnter ? undefined : words.noneHelp} action={add} />;
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {add ?? <span />}
        {open.length > 0 && open.length < data.bills.length ? (
          <div className="flex gap-1">
            {[false, true].map((value) => (
              <Button
                key={String(value)}
                variant={all === value ? "secondary" : "ghost"}
                className={tall}
                aria-pressed={all === value}
                onClick={() => setAll(value)}
              >
                {value ? words.filterAll : words.filterOpen}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="bg-card divide-y rounded-xl border">
        {shown.map((bill) => (
          <li key={bill.id}>
            <Link
              className="hover:bg-muted/50 grid gap-x-4 gap-y-1 p-4 text-sm md:grid-cols-[2fr_1.5fr_1fr_auto] md:items-center"
              href={`${ACCOUNTING_PATH}/bills/${bill.id}`}
              prefetch={false}
            >
              <span className="min-w-0">
                <span className="font-medium" dir="auto">
                  {bill.supplierName ?? words.wagesName}
                </span>
                {bill.billNumber ? (
                  <span className="text-muted-foreground">
                    {" · "}
                    <bdi dir="ltr">{bill.billNumber}</bdi>
                  </span>
                ) : null}
              </span>
              <span className="text-muted-foreground min-w-0">
                {placeLabel(data.places, bill.placeId, locale, copy)}
                <span className="block text-xs">
                  {words.dueDate}: {day(bill.dueDate, locale)}
                </span>
              </span>
              <span className="font-medium md:text-end">
                <Money minor={bill.leftMinor > 0 ? bill.leftMinor : bill.payableMinor} locale={locale} />{" "}
                <span className="text-muted-foreground text-xs font-normal">
                  {bill.paidMinor > 0 && bill.leftMinor > 0 ? words.left : copy.amountUnit}
                </span>
              </span>
              <span className="md:min-w-36 md:justify-self-end">
                <BillStatus bill={bill} copy={copy} locale={locale} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

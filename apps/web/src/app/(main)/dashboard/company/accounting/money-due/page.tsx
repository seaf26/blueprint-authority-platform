import { accountingMoneyDue } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { MoneyDueBoard } from "./money-due-board";

export const generateMetadata = () => accountingTitle("moneyDue");

/** Spec 370: what clients still have to pay. */
export default function Page() {
  return (
    <AccountingPage title={(copy) => copy.tabs.moneyDue} help={(copy) => copy.due.help} read={accountingMoneyDue}>
      {(data, locale) => <MoneyDueBoard locale={locale} data={data} />}
    </AccountingPage>
  );
}

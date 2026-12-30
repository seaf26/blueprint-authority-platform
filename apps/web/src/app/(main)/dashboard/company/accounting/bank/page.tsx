import { accountingBank } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { BankBoard } from "./bank-board";

export const generateMetadata = () => accountingTitle("bank");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Spec 384: the bank statement beside the company's own books, and the cheques the bank has not paid yet. */
export default async function Page({ searchParams }: { searchParams: Promise<{ statement?: string | string[] }> }) {
  const { statement } = await searchParams;
  const asked = typeof statement === "string" && UUID.test(statement) ? statement : null;
  return (
    <AccountingPage
      title={(copy) => copy.bank.title}
      help={(copy) => copy.bank.help}
      read={(handle) => accountingBank(handle, asked)}
    >
      {(data, locale) => <BankBoard key={asked ?? "open"} locale={locale} data={data} asked={asked !== null} />}
    </AccountingPage>
  );
}

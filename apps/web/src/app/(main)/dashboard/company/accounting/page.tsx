import { accountingOverview } from "@/server/company-accounting";

import { AccountingHome } from "./accounting-home";
import { AccountingPage, accountingTitle } from "./accounting-page";

export const generateMetadata = () => accountingTitle("overview");

/** Spec 370: a contractor company's own books. The first page says what waits for the person who opens it. */
export default function Page() {
  return (
    <AccountingPage title={(copy) => copy.title} help={() => ""} read={accountingOverview}>
      {(data, locale) => <AccountingHome locale={locale} data={data} />}
    </AccountingPage>
  );
}

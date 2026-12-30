import type { Costs } from "@/lib/company/accounting";
import { accountingCosts } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { CostsBoard } from "./costs-board";

export const generateMetadata = () => accountingTitle("costs");

/** Every project here is one this person may only see in percentages. */
const sharesOnly = (data: Costs) => data.projects.length === 0 && data.shares.length > 0;

/** Spec 370: cost against budget. A Site Manager's answer holds percentages only, so the page has no amount to show. */
export default function Page() {
  return (
    <AccountingPage
      title={(copy) => copy.tabs.costs}
      help={(copy, data) => (data && sharesOnly(data) ? copy.costs.helpShares : copy.costs.help)}
      read={accountingCosts}
      noAmounts={sharesOnly}
    >
      {(data, locale) => <CostsBoard locale={locale} data={data} />}
    </AccountingPage>
  );
}

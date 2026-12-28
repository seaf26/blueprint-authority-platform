import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { paymentRuleChangeCopy } from "@/lib/i18n/payment-rule-change-copy";
import { type PaymentRuleState, rulesNotice } from "@/lib/payment-rule-changes.mjs";

/** On the Payments page: only when new rules wait for an answer, or this reader can prepare the first ones. */
export function PaymentRulesNotice({
  locale,
  contractPath,
  state,
}: {
  locale: DashboardLocale;
  contractPath: string;
  state: PaymentRuleState | null;
}) {
  const copy = paymentRuleChangeCopy[locale];
  const notice = state ? rulesNotice(state) : null;
  if (!notice) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>
          {{ "your-turn": copy.cardYourTurn, waiting: copy.cardWaiting, prepare: copy.cardPrepare }[notice]}
        </CardDescription>
        <div>
          <Button asChild size="sm" variant={notice === "waiting" ? "outline" : "default"}>
            <Link href={`${contractPath}/payments/rules`}>{copy.link}</Link>
          </Button>
        </div>
      </CardHeader>
    </Card>
  );
}

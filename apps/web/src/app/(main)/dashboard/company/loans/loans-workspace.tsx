"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import type { LoanOverview } from "@/lib/company/loans";
import { companyLoansCopy } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../people/form-parts";
import { AskDialog } from "./ask-dialog";
import { LoanList } from "./loan-parts";

/** What waits for the reader first, then their own loans, then everybody's for those who follow them. */
export function LoansWorkspace({
  overview,
  locale,
}: {
  readonly overview: LoanOverview;
  readonly locale: DashboardLocale;
}) {
  const copy = companyLoansCopy[locale];
  const router = useRouter();
  const [asking, setAsking] = useState<"me" | "other" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const { me } = overview;

  const opener = (who: "me" | "other") => (
    <Button
      type="button"
      className={tapClass}
      onClick={() => {
        setMessage(null);
        setAsking(who);
      }}
    >
      {who === "me" ? copy.ask : copy.askFor}
    </Button>
  );

  const work = [
    { title: copy.toCheck, loans: overview.toCheck, action: copy.checkIt },
    { title: copy.toApprove, loans: overview.toApprove, action: copy.approveIt },
    { title: copy.toPay, loans: overview.toPay, action: copy.payIt },
    { title: copy.toRecord, loans: overview.toRecord, action: copy.payIt, hint: copy.toRecordHint },
  ];

  return (
    <>
      {overview.hasRules ? null : <p className="bg-info-bg text-info rounded-md px-3 py-2 text-sm">{copy.noRules}</p>}
      <MessageLine message={message} />
      {work.map(({ title, loans, action, hint }) =>
        loans.length > 0 ? (
          <PageSection key={title} title={title}>
            <div className="grid gap-3">
              {hint ? <p className="text-muted-foreground text-sm">{hint}</p> : null}
              <LoanList withName action={action} loans={loans} locale={locale} />
            </div>
          </PageSection>
        ) : null,
      )}
      {me ? (
        <PageSection action={me.mayAsk ? opener("me") : undefined} title={copy.myLoans}>
          <div className="grid gap-4">
            {me.loans.length > 0 ? (
              <LoanList loans={me.loans} locale={locale} withName={false} />
            ) : (
              <p className="text-sm">{copy.noLoans}</p>
            )}
            {!me.mayAsk && me.loans.some(({ state }) => ["asked", "checked", "approved"].includes(state)) ? (
              <p className="text-muted-foreground text-sm">{copy.oneAtATime}</p>
            ) : null}
          </div>
        </PageSection>
      ) : null}
      {overview.askFor.length > 0 ? (
        <PageSection action={opener("other")} title={copy.askForTitle}>
          <p className="text-muted-foreground text-sm">{copy.askForHint}</p>
        </PageSection>
      ) : null}
      {overview.readsAll ? (
        <PageSection title={copy.current}>
          <div className="grid gap-4">
            {overview.current.length > 0 ? (
              <LoanList withName loans={overview.current} locale={locale} />
            ) : (
              <p className="text-sm">{copy.noCurrent}</p>
            )}
            {overview.ended.length > 0 ? (
              <details>
                <summary className="text-muted-foreground cursor-pointer py-1 text-sm">{copy.ended}</summary>
                <div className="pt-2">
                  <LoanList withName loans={overview.ended} locale={locale} />
                </div>
              </details>
            ) : null}
          </div>
        </PageSection>
      ) : null}
      {asking ? (
        <AskDialog
          locale={locale}
          people={overview.askFor}
          personId={asking === "me" ? (me?.personId ?? null) : null}
          onClose={() => setAsking(null)}
          onSent={() => {
            setMessage({ kind: "ok", text: copy.sent });
            setAsking(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

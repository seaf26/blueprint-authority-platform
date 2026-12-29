"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { dayText, sendPeople } from "@/lib/company/people";
import {
  moneyText,
  type Trade,
  type TradeRate,
  tradeName,
  WORKERS_API,
  type WorkersOverview,
  type WorkersRates,
} from "@/lib/company/workers";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy, workersError } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass, type Message, MessageLine, tapClass } from "../../people/form-parts";

const RATE_BADGE: Record<TradeRate["state"], StatusKey> = {
  waiting: "in-review",
  approved: "approved",
  refused: "rejected",
  replaced: "pending",
};

export function RatesWorkspace({
  overview,
  rates: initial,
  locale,
}: {
  readonly overview: WorkersOverview;
  readonly rates: WorkersRates;
  readonly locale: DashboardLocale;
}) {
  const copy = companyWorkersCopy[locale];
  const router = useRouter();
  const [rates, setRates] = useState(initial);
  const [suggesting, setSuggesting] = useState<string | null>(null);
  const [addingTrade, setAddingTrade] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setRates(initial), [initial]);

  function saved(next: WorkersRates) {
    setRates(next);
    setSuggesting(null);
    setMessage({ kind: "ok", text: copy.rateSaved });
    router.refresh();
  }

  async function decide(rate: TradeRate, approve: boolean) {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<WorkersRates>(`${WORKERS_API}/rates/${rate.id}/decide`, "POST", {
      approve,
      recordVersion: rate.recordVersion,
    });
    setPending(false);
    if (result.ok) return saved(result.data);
    setMessage({ kind: "error", text: workersError(copy, result.status, result.code) });
    router.refresh();
  }

  return (
    <PageSection
      title={copy.ratesTab}
      action={
        overview.canManage ? (
          <Button type="button" className={tapClass} variant="outline" onClick={() => setAddingTrade(true)}>
            {copy.addTrade}
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4">
        <p className="text-muted-foreground text-sm">
          {copy.ratesIntro} {copy.ratesHistoryHint}
        </p>
        <MessageLine message={message} />
        <ul className="grid gap-3 lg:grid-cols-2">
          {rates.trades.map((trade) => {
            const waiting = trade.rates.filter(({ state }) => state === "waiting");
            const earlier = trade.rates.filter(({ state }) => state !== "waiting");
            const name = tradeName(rates.trades, trade.id, locale);
            return (
              <li key={trade.id} className="grid content-start gap-3 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid gap-0.5">
                    <span className="text-sm font-semibold">
                      <bdi>{name}</bdi>
                    </span>
                    <span className="text-sm tabular-nums">
                      {trade.today === null
                        ? copy.noRate
                        : fill(copy.todayRate, { rate: moneyText(trade.today, locale) })}
                    </span>
                  </div>
                  <Button
                    type="button"
                    aria-label={`${rates.canDecide ? copy.setRate : copy.suggest}: ${name}`}
                    className={tapClass}
                    disabled={pending}
                    variant="outline"
                    onClick={() => setSuggesting(trade.id)}
                  >
                    {rates.canDecide ? copy.setRate : copy.suggest}
                  </Button>
                </div>
                {waiting.map((rate) => (
                  <div key={rate.id} className="bg-muted/40 grid gap-2 rounded-md p-3">
                    <RateLine locale={locale} rate={rate} />
                    {rates.canDecide ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          className={tapClass}
                          disabled={pending}
                          onClick={() => void decide(rate, true)}
                        >
                          {copy.approveRate}
                        </Button>
                        <Button
                          type="button"
                          className={tapClass}
                          disabled={pending}
                          variant="outline"
                          onClick={() => void decide(rate, false)}
                        >
                          {copy.refuseRate}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
                {earlier.length > 0 ? (
                  <details>
                    <summary className="text-muted-foreground cursor-pointer py-1 text-sm">{copy.earlierRates}</summary>
                    <ul className="grid gap-3 pt-2">
                      {earlier.map((rate) => (
                        <li key={rate.id}>
                          <RateLine locale={locale} rate={rate} />
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {suggesting ? (
        <RateDialog
          library={rates.library}
          locale={locale}
          title={fill(copy.rateFor, { trade: tradeName(rates.trades, suggesting, locale) })}
          today={rates.today}
          tradeId={suggesting}
          onClose={() => setSuggesting(null)}
          onSaved={saved}
        />
      ) : null}
      {addingTrade ? (
        <TradeDialog
          locale={locale}
          onClose={() => setAddingTrade(false)}
          onSaved={() => {
            setAddingTrade(false);
            setMessage({ kind: "ok", text: copy.tradeAdded });
            router.refresh();
          }}
        />
      ) : null}
    </PageSection>
  );
}

function RateLine({ rate, locale }: { readonly rate: TradeRate; readonly locale: DashboardLocale }) {
  const copy = companyWorkersCopy[locale];
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular-nums">
          {fill(copy.rateLine, { amount: moneyText(rate.amount, locale), from: dayText(rate.from, locale) })}
        </span>
        <StatusBadge status={RATE_BADGE[rate.state]}>{copy.rateStates[rate.state]}</StatusBadge>
      </div>
      <bdi className="text-muted-foreground text-xs">
        {joinFacts(
          [
            fill(copy.suggestedBy, { who: rate.suggestedBy ?? copy.someone }),
            ...(rate.decidedAt && rate.state !== "replaced"
              ? [fill(copy.decidedBy, { who: rate.decidedBy ?? copy.someone })]
              : []),
          ],
          locale,
        )}
      </bdi>
    </div>
  );
}

function RateDialog({
  title,
  tradeId,
  today,
  library,
  locale,
  onSaved,
  onClose,
}: {
  readonly title: string;
  readonly tradeId: string;
  readonly today: string;
  readonly library: WorkersRates["library"];
  readonly locale: DashboardLocale;
  readonly onSaved: (next: WorkersRates) => void;
  readonly onClose: () => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0 || !from) return setError(copy.rateBad);
    setPending(true);
    setError(null);
    const result = await sendPeople<WorkersRates>(`${WORKERS_API}/rates`, "POST", {
      tradeId,
      amount: Number(amount),
      from,
    });
    setPending(false);
    if (result.ok) return onSaved(result.data);
    setError(result.status === 422 ? copy.rateBad : workersError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={copy.ratesHistoryHint}
      locale={locale}
      pending={pending}
      title={title}
      onClose={onClose}
      onSubmit={save}
    >
      {library.length > 0 ? (
        <FormField wide label={copy.fromLibrary}>
          <select
            className={fieldClass}
            value=""
            onChange={(event) => event.target.value && setAmount(event.target.value)}
          >
            <option value="">{copy.fromLibraryNone}</option>
            {library.map((item) => (
              <option key={`${item.name}/${item.amount}`} value={item.amount}>
                {`${item.name}: ${moneyText(item.amount, locale)}`}
              </option>
            ))}
          </select>
        </FormField>
      ) : null}
      <FormField label={copy.rateAmount}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="ltr"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </FormField>
      <FormField label={copy.rateFrom}>
        <input className={fieldClass} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
      </FormField>
    </FormDialog>
  );
}

function TradeDialog({
  locale,
  onSaved,
  onClose,
}: {
  readonly locale: DashboardLocale;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    if (!nameAr.trim() && !nameEn.trim()) return setError(copy.tradeNeed);
    setPending(true);
    setError(null);
    const result = await sendPeople<{ trades: Trade[] }>(`${WORKERS_API}/trades`, "POST", {
      nameAr: nameAr.trim() || null,
      nameEn: nameEn.trim() || null,
    });
    setPending(false);
    if (result.ok) return onSaved();
    setError(workersError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      locale={locale}
      pending={pending}
      title={copy.addTrade}
      onClose={onClose}
      onSubmit={save}
    >
      <FormField label={copy.tradeAr}>
        <input
          className={fieldClass}
          dir="rtl"
          maxLength={80}
          value={nameAr}
          onChange={(event) => setNameAr(event.target.value)}
        />
      </FormField>
      <FormField label={copy.tradeEn}>
        <input
          className={fieldClass}
          dir="ltr"
          maxLength={80}
          value={nameEn}
          onChange={(event) => setNameEn(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}

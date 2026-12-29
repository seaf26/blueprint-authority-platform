"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { sendPeople } from "@/lib/company/people";
import { type FoundWorker, placeUrl, type Trade, tradeName } from "@/lib/company/workers";
import { companyWorkersCopy, workersError } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass, tapClass } from "../people/form-parts";

/** The name comes first: someone who worked for the company before is put on the list, not added a second time. */
export function AddWorkerDialog({
  placeId,
  trades,
  locale,
  onAdded,
  onClose,
}: {
  readonly placeId: string;
  readonly trades: readonly Trade[];
  readonly locale: DashboardLocale;
  readonly onAdded: (name: string) => void;
  readonly onClose: () => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [name, setName] = useState("");
  const [found, setFound] = useState<FoundWorker[] | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [tradeId, setTradeId] = useState("");
  const [phone, setPhone] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [sameNameSeen, setSameNameSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send<T>(path: string, body?: Record<string, unknown>) {
    setPending(true);
    setError(null);
    const result = await sendPeople<T>(`${placeUrl(placeId)}/${path}`, "POST", body);
    setPending(false);
    if (!result.ok)
      setError(result.code === "SAME_NAME" ? copy.sameName : workersError(copy, result.status, result.code));
    if (!result.ok && result.code === "SAME_NAME") setSameNameSeen(true);
    return result;
  }

  async function look() {
    if (name.trim().length < 2) return setError(copy.needText);
    const result = await send<{ workers: FoundWorker[] }>("find", { name: name.trim() });
    if (!result.ok) return;
    setFound(result.data.workers);
    setIsNew(result.data.workers.length === 0);
  }

  async function putHere(worker: FoundWorker) {
    const result = await send(`workers/${worker.id}/list`);
    if (result.ok) onAdded(worker.name);
  }

  async function add() {
    if (!name.trim() || !tradeId) return setError(copy.errors.invalid);
    const result = await send("workers", {
      sameNameSeen,
      worker: { name: name.trim(), tradeId, phone: phone.trim() || null, idNumber: idNumber.trim() || null },
    });
    if (result.ok) onAdded(name.trim());
  }

  return (
    <FormDialog
      open
      copy={{ save: isNew ? copy.save : copy.look, saving: copy.saving, cancel: copy.cancel }}
      error={error}
      hint={copy.addHint}
      locale={locale}
      pending={pending}
      title={copy.addWorker}
      onClose={onClose}
      onSubmit={isNew ? add : look}
    >
      <FormField wide hint={copy.nameHint} label={copy.name}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="auto"
          maxLength={160}
          value={name}
          onChange={(event) => {
            // Another name is another question: what was found for the last one no longer answers it.
            setName(event.target.value);
            setFound(null);
            setIsNew(false);
            setSameNameSeen(false);
          }}
        />
      </FormField>
      {found && found.length > 0 ? (
        <div className="grid gap-2 sm:col-span-2">
          <p className="text-sm font-medium">{copy.found}</p>
          <ul className="grid gap-2">
            {found.map((worker) => (
              <li key={worker.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <span className="grid min-w-0 gap-0.5 text-sm">
                  <span className="font-semibold break-words">
                    <bdi>{worker.name}</bdi>
                  </span>
                  <span className="text-muted-foreground text-xs">
                    <bdi>{tradeName(trades, worker.tradeId, locale)}</bdi>
                  </span>
                </span>
                {worker.isHere ? (
                  <span className="text-muted-foreground text-xs">{copy.isHere}</span>
                ) : (
                  <Button
                    type="button"
                    className={tapClass}
                    disabled={pending}
                    variant="outline"
                    onClick={() => void putHere(worker)}
                  >
                    {copy.putHere}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {isNew ? null : (
            <Button type="button" className={`${tapClass} w-fit`} variant="ghost" onClick={() => setIsNew(true)}>
              {copy.newWorker}
            </Button>
          )}
        </div>
      ) : null}
      {found?.length === 0 ? <p className="text-sm sm:col-span-2">{copy.foundNobody}</p> : null}
      {isNew ? (
        <WorkerFields
          idHint={`${copy.optional} ${copy.idHint}`}
          idNumber={idNumber}
          locale={locale}
          phone={phone}
          tradeId={tradeId}
          trades={trades}
          onIdNumber={setIdNumber}
          onPhone={setPhone}
          onTrade={setTradeId}
        />
      ) : null}
    </FormDialog>
  );
}

/** Trade, phone and ID number: the same three boxes when a worker is added and when their details change. */
export function WorkerFields({
  trades,
  tradeId,
  phone,
  idNumber,
  idHint,
  locale,
  onTrade,
  onPhone,
  onIdNumber,
}: {
  readonly trades: readonly Trade[];
  readonly tradeId: string;
  readonly phone: string;
  /** Null when this reader cannot write one. */
  readonly idNumber: string | null;
  readonly idHint: string;
  readonly locale: DashboardLocale;
  readonly onTrade: (value: string) => void;
  readonly onPhone: (value: string) => void;
  readonly onIdNumber: (value: string) => void;
}) {
  const copy = companyWorkersCopy[locale];
  return (
    <>
      <FormField label={copy.trade}>
        <select className={fieldClass} value={tradeId} onChange={(event) => onTrade(event.target.value)}>
          <option value="" />
          {trades.map(({ id }) => (
            <option key={id} value={id}>
              {tradeName(trades, id, locale)}
            </option>
          ))}
        </select>
      </FormField>
      <FormField hint={copy.optional} label={copy.phone}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="ltr"
          inputMode="tel"
          maxLength={20}
          value={phone}
          onChange={(event) => onPhone(event.target.value)}
        />
      </FormField>
      {idNumber === null ? (
        <p className="text-muted-foreground text-sm sm:col-span-2">{idHint}</p>
      ) : (
        <FormField wide hint={idHint} label={copy.idNumber}>
          <input
            autoComplete="off"
            className={fieldClass}
            dir="ltr"
            inputMode="text"
            maxLength={20}
            value={idNumber}
            onChange={(event) => onIdNumber(event.target.value)}
          />
        </FormField>
      )}
    </>
  );
}

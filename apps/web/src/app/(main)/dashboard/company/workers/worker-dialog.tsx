"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { momentText, sendPeople } from "@/lib/company/people";
import { placeUrl, type Trade, WORKERS_API, type WorkerRecord } from "@/lib/company/workers";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy, workersError } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import { FormDialog, FormField, fieldClass, tapClass } from "../people/form-parts";
import { WorkerFields } from "./add-worker-dialog";

/** One worker's details, for the Site Manager and HR. The ID number itself opens for HR alone, one press at a time. */
export function WorkerDialog({
  workerId,
  placeId,
  isListed,
  trades,
  locale,
  onChanged,
  onClose,
}: {
  readonly workerId: string;
  readonly placeId: string;
  readonly isListed: boolean;
  readonly trades: readonly Trade[];
  readonly locale: DashboardLocale;
  readonly onChanged: (text: string) => void;
  readonly onClose: () => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [record, setRecord] = useState<WorkerRecord | null>(null);
  const [name, setName] = useState("");
  const [tradeId, setTradeId] = useState("");
  const [phone, setPhone] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [shownNumber, setShownNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${WORKERS_API}/${workerId}`, { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => {
        const answer = response.ok ? ((await response.json()) as { data: WorkerRecord }) : null;
        if (!active) return;
        if (!answer) return setError(workersError(copy, response.status, ""));
        setRecord(answer.data);
        setName(answer.data.name);
        setTradeId(answer.data.tradeId);
        setPhone(answer.data.phone ?? "");
      })
      .catch(() => active && setError(copy.errors.network));
    return () => {
      active = false;
    };
  }, [workerId, copy]);

  async function send<T>(path: string, method: "POST" | "PUT", body?: Record<string, unknown>) {
    setPending(true);
    setError(null);
    const result = await sendPeople<T>(path, method, body);
    setPending(false);
    if (!result.ok) setError(workersError(copy, result.status, result.code));
    return result;
  }

  async function save() {
    if (!record) return;
    if (!name.trim() || !tradeId) return setError(copy.errors.invalid);
    const result = await send(`${WORKERS_API}/${workerId}`, "PUT", {
      recordVersion: record.recordVersion,
      worker: { name: name.trim(), tradeId, phone: phone.trim() || null, idNumber: idNumber.trim() || null },
    });
    if (result.ok) onChanged(copy.saved);
  }

  async function takeOff() {
    const result = await send(`${placeUrl(placeId)}/workers/${workerId}/unlist`, "POST");
    if (result.ok && record) onChanged(fill(copy.takenOff, { name: record.name }));
  }

  async function showNumber() {
    const result = await send<{ idNumber: string }>(`${WORKERS_API}/${workerId}/show-number`, "POST");
    if (result.ok) setShownNumber(result.data.idNumber);
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      locale={locale}
      pending={pending || record === null}
      title={copy.editTitle}
      onClose={onClose}
      onSubmit={save}
    >
      {record ? (
        <>
          <FormField wide label={copy.name}>
            <input
              autoComplete="off"
              className={fieldClass}
              dir="auto"
              maxLength={160}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
          <WorkerFields
            idHint={
              record.hasIdNumber
                ? `${copy.idOnRecord} ${record.canOpenNumber ? copy.idReplace : copy.idReplaceHr}`
                : copy.idHint
            }
            idNumber={record.hasIdNumber && !record.canOpenNumber ? null : idNumber}
            locale={locale}
            phone={phone}
            tradeId={tradeId}
            trades={trades}
            onIdNumber={setIdNumber}
            onPhone={setPhone}
            onTrade={setTradeId}
          />
          {record.hasIdNumber && record.canOpenNumber ? (
            <div className="grid justify-items-start gap-1 sm:col-span-2">
              {shownNumber === null ? (
                <Button
                  type="button"
                  className={tapClass}
                  disabled={pending}
                  variant="outline"
                  onClick={() => void showNumber()}
                >
                  {copy.showNumber}
                </Button>
              ) : (
                <p className="text-base font-semibold tabular-nums" role="status">
                  <bdi dir="ltr">{shownNumber}</bdi>
                </p>
              )}
              <span className="text-muted-foreground text-xs">{copy.numberShown}</span>
            </div>
          ) : null}
          {record.sites.length > 0 ? (
            <p className="text-sm sm:col-span-2">
              {copy.onSites}:{" "}
              <bdi>
                {joinFacts(
                  record.sites.map((site) => oneLanguage(site, locale) ?? site),
                  locale,
                )}
              </bdi>
            </p>
          ) : null}
          {isListed ? (
            <div className="grid justify-items-start gap-1 sm:col-span-2">
              <Button
                type="button"
                className={tapClass}
                disabled={pending}
                variant="outline"
                onClick={() => void takeOff()}
              >
                {copy.takeOff}
              </Button>
              <span className="text-muted-foreground text-xs">{copy.takeOffHint}</span>
            </div>
          ) : null}
          {record.history && record.history.length > 0 ? (
            <details className="sm:col-span-2">
              <summary className="cursor-pointer py-2 text-sm font-medium">{copy.history}</summary>
              <ol className="grid gap-2 pt-1">
                {record.history.map((entry) => (
                  <li key={entry.id} className="grid gap-0.5 text-sm">
                    <bdi>
                      {joinFacts(
                        [
                          copy.workerHistory[entry.action] ?? entry.action,
                          entry.by ?? copy.someone,
                          ...entry.fields.map((field) => copy.fieldNames[field] ?? field),
                        ],
                        locale,
                      )}
                    </bdi>
                    <span className="text-muted-foreground text-xs">{momentText(entry.at, locale)}</span>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </>
      ) : null}
    </FormDialog>
  );
}

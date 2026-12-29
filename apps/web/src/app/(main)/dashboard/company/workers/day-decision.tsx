"use client";

import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { countText, momentText, sendPeople } from "@/lib/company/people";
import { type WorkersDay, workersDayUrl } from "@/lib/company/workers";
import { amountText, fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass, tapClass } from "../people/form-parts";

/** The Site Manager's side of a day: approve it, or send it back. HR alone opens an approved day again. */
export function DayDecision({
  data,
  came,
  subcontractorPeople,
  blockedBy,
  locale,
  onDone,
  onRefused,
}: {
  readonly data: WorkersDay;
  readonly came: number;
  readonly subcontractorPeople: number;
  /** Why the day cannot be decided on from this screen just now. */
  readonly blockedBy: string | null;
  readonly locale: DashboardLocale;
  readonly onDone: (next: WorkersDay, text: string) => void;
  readonly onRefused: (status: number, code: string) => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [asking, setAsking] = useState<"approve" | "send-back" | "reopen" | null>(null);
  const [text, setText] = useState("");
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const twice = data.workers.filter((worker) => worker.came && worker.elsewhere.length > 0);
  const waits = data.state === "open" || data.state === "returned";

  async function send(action: "approve" | "send-back" | "reopen", body: Record<string, unknown>, done: string) {
    setPending(true);
    setError(null);
    const result = await sendPeople<WorkersDay>(`${workersDayUrl(data.place.id, data.day)}/${action}`, "POST", {
      ...body,
      recordVersion: data.recordVersion,
    });
    setPending(false);
    setAsking(null);
    if (result.ok) onDone(result.data, done);
    else onRefused(result.status, result.code);
  }

  function sendText() {
    if (!text.trim()) return setError(copy.needText);
    if (asking === "send-back") void send("send-back", { note: text.trim() }, copy.daySentBack);
    if (asking === "reopen") void send("reopen", { reason: text.trim() }, copy.dayReopened);
  }

  return (
    <>
      {data.canApprove && data.youTicked ? (
        <p className="text-sm">{copy.youTicked}</p>
      ) : null}
      {waits && data.canTick && !data.canApprove ? (
        <p className="text-muted-foreground text-sm">{copy.managerApproves}</p>
      ) : null}
      {data.canApprove && !data.youTicked ? (
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button
            type="button"
            className={tapClass}
            disabled={pending || blockedBy !== null}
            onClick={() => {
              setSeen(false);
              setAsking("approve");
            }}
          >
            {copy.approve}
          </Button>
          <Button
            type="button"
            className={tapClass}
            disabled={pending || blockedBy !== null}
            variant="outline"
            onClick={() => {
              setText("");
              setError(null);
              setAsking("send-back");
            }}
          >
            {copy.sendBack}
          </Button>
          {blockedBy ? <span className="text-muted-foreground text-sm">{blockedBy}</span> : null}
        </div>
      ) : null}
      {data.canReopen ? (
        <Button
          type="button"
          className={`${tapClass} w-fit`}
          disabled={pending}
          variant="outline"
          onClick={() => {
            setText("");
            setError(null);
            setAsking("reopen");
          }}
        >
          {copy.reopen}
        </Button>
      ) : null}

      {data.history && data.history.length > 0 ? (
        <details className="border-t pt-3">
          <summary className="cursor-pointer py-2 text-sm font-medium">{copy.history}</summary>
          <ol className="grid gap-2 pt-1">
            {data.history.map((entry) => (
              <li key={entry.id} className="grid gap-0.5 text-sm">
                <span>
                  <bdi>
                    {joinFacts(
                      [
                        copy.actions[entry.action],
                        entry.by ?? copy.someone,
                        ...(entry.changes ? [amountText(copy.changes, entry.changes, locale)] : []),
                      ],
                      locale,
                    )}
                  </bdi>
                </span>
                <span className="text-muted-foreground text-xs">{momentText(entry.at, locale)}</span>
                {entry.reason ? <bdi className="text-sm">{entry.reason}</bdi> : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      <AlertDialog open={asking === "approve"} onOpenChange={(open) => !open && !pending && setAsking(null)}>
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.approveTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {fill(copy.approveText, {
                count: countText(came, locale),
                sub: countText(subcontractorPeople, locale),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {twice.length > 0 ? (
            <div className="bg-warning-bg text-warning grid gap-2 rounded-md p-3 text-sm">
              <p className="font-medium">{copy.twoSitesText}</p>
              <ul className="grid max-h-40 gap-1 overflow-y-auto">
                {twice.map((worker) => (
                  <li key={worker.id}>
                    <bdi>
                      {worker.name}
                      {worker.elsewhere.some(({ label }) => label !== null)
                        ? ` (${joinFacts(
                            worker.elsewhere.flatMap(({ label }) => (label === null ? [] : [label])),
                            locale,
                          )})`
                        : ""}
                    </bdi>
                  </li>
                ))}
              </ul>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  checked={seen}
                  className="accent-primary size-5 shrink-0"
                  type="checkbox"
                  onChange={(event) => setSeen(event.target.checked)}
                />
                {copy.twoSitesSure}
              </label>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel className={tapClass}>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className={tapClass}
              disabled={pending || (twice.length > 0 && !seen)}
              onClick={() => void send("approve", { twoSitesSeen: twice.length > 0 && seen }, copy.dayApproved)}
            >
              {copy.approve}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FormDialog
        copy={{ save: asking === "reopen" ? copy.reopen : copy.sendBack, saving: copy.saving, cancel: copy.cancel }}
        error={error}
        hint={asking === "reopen" ? copy.reopenHint : copy.sendBackHint}
        locale={locale}
        open={asking === "send-back" || asking === "reopen"}
        pending={pending}
        title={asking === "reopen" ? copy.reopenTitle : copy.sendBackTitle}
        onClose={() => setAsking(null)}
        onSubmit={sendText}
      >
        <FormField wide label={asking === "reopen" ? copy.reason : copy.note}>
          <textarea
            className={fieldClass}
            dir="auto"
            maxLength={500}
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </FormField>
      </FormDialog>
    </>
  );
}

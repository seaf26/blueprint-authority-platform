"use client";

import { type ReactNode, useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { dayPage } from "@/lib/company/attendance";
import { type OvertimeRequest, overtimeRequestUrl } from "@/lib/company/overtime";
import { overtimeMinutes } from "@/lib/company/overtime-hours.mjs";
import { dayText, momentText, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, overtimeError, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { ReasonDialog } from "../../../leave/requests/[requestId]/reason-dialog";
import { type Message, MessageLine, tapClass } from "../../../people/form-parts";
import { clockRange, OvertimeHistory, StageBadge } from "../../overtime-parts";
import { AgreeAnswer, ExtraAnswer } from "./answer-parts";

type Asking = "refuse" | "refuse-extra" | "call-off" | "send-back" | "withdraw";

export function RequestWorkspace({
  initial,
  locale,
}: {
  readonly initial: OvertimeRequest;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const router = useRouter();
  const [request, setRequest] = useState(initial);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => setRequest(initial), [initial]);

  /** Sends one step. The answer is the entry as it now is; a problem comes back as a sentence. */
  async function step(action: string, body: Record<string, unknown>, done: string): Promise<string | null> {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<OvertimeRequest>(`${overtimeRequestUrl(request.id)}/${action}`, "POST", {
      ...body,
      recordVersion: request.recordVersion,
    });
    setPending(false);
    if (result.ok) {
      setRequest(result.data);
      setAsking(null);
      setMessage({ kind: "ok", text: done });
      return null;
    }
    // Somebody was faster: the latest is read behind the message.
    if (result.code === "VERSION_CONFLICT" || result.code === "MONTH_CHECKED" || result.status === 404)
      router.refresh();
    return overtimeError(copy, result.status, result.code);
  }

  async function withdraw() {
    setAsking(null);
    const problem = await step("withdraw", {}, copy.withdrawnDone);
    if (problem) setMessage({ kind: "error", text: problem });
  }

  /** The steps that need a few words. */
  const reasons: Record<
    Exclude<Asking, "withdraw">,
    { action: string; hint: string; send: (reason: string) => Promise<string | null> }
  > = {
    refuse: {
      action: copy.refuse,
      hint: copy.refuseHint,
      send: (reason) => step("refuse", { reason }, copy.refusedDone),
    },
    "refuse-extra": {
      action: copy.refuseExtra,
      hint: copy.refuseExtraHint,
      send: (reason) =>
        step(
          "answer-extra",
          { accept: false, minutes: request.hours.extra, reason, limitSeen: false },
          copy.extraRefusedDone,
        ),
    },
    "call-off": {
      action: copy.callOff,
      hint: copy.callOffHint,
      send: (reason) => step("call-off", { reason }, copy.calledOffDone),
    },
    "send-back": {
      action: copy.sendBack,
      hint: copy.sendBackHint,
      send: (reason) => step("send-back", { reason }, copy.sentBackDone),
    },
  };
  const withWords = asking === null || asking === "withdraw" ? null : reasons[asking];
  const changed = request.askedFrom !== request.from || request.askedTo !== request.to;

  return (
    <>
      <MessageLine message={message} />
      <PageSection action={<StageBadge entry={request} locale={locale} />} title={copy.facts}>
        <div className="grid gap-4">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Fact label={copy.day}>{dayText(request.day, locale)}</Fact>
            <Fact label={copy.kind}>{copy.kinds[request.kind]}</Fact>
            <Fact label={copy.time}>{clockRange(request.from, request.to, locale)}</Fact>
            <Fact label={copy.length}>{timeText(request.hours.agreed, locale)}</Fact>
            {changed ? (
              <Fact label={copy.askedFor}>
                {joinFacts(
                  [
                    clockRange(request.askedFrom, request.askedTo, locale),
                    timeText(overtimeMinutes(request.askedFrom, request.askedTo), locale),
                  ],
                  locale,
                )}
              </Fact>
            ) : null}
            <Fact label={copy.reasonLabel}>
              <bdi>{request.reason}</bdi>
            </Fact>
            <Fact label={request.enteredBy ? copy.arrangedBy : copy.asked}>
              {joinFacts(
                [...(request.enteredBy ? [request.enteredBy] : []), momentText(request.askedAt, locale)],
                locale,
              )}
            </Fact>
            {request.agreedAt && !request.enteredBy ? (
              <Fact label={copy.agreedBy}>
                {joinFacts([request.agreedBy ?? copy.someone, momentText(request.agreedAt, locale)], locale)}
              </Fact>
            ) : null}
            {request.answer ? (
              <Fact label={copy.answerLabels[request.state]}>
                <bdi>{request.answer}</bdi>
                {(request.closedBy ?? request.extraBy) ? (
                  <span className="text-muted-foreground block text-xs">{request.closedBy ?? request.extraBy}</span>
                ) : null}
              </Fact>
            ) : null}
          </dl>
          {request.agreedBefore === false ? <p className="text-warning text-sm">{copy.agreedLate}</p> : null}
          {request.overLimit ? <p className="text-warning text-sm">{copy.overLimit}</p> : null}
          {request.waitsFor.length > 0 && !request.mayAgree && !request.mayAnswerExtra ? (
            <p className="text-sm">{fill(copy.waitsFor, { who: joinFacts(request.waitsFor, locale) })}</p>
          ) : null}
          {request.monthChecked ? <p className="text-muted-foreground text-sm">{copy.monthIsChecked}</p> : null}
        </div>
      </PageSection>

      {request.state === "agreed" ? <Compared locale={locale} request={request} /> : null}
      {request.mayAgree ? (
        <AgreeAnswer
          key={request.recordVersion}
          locale={locale}
          pending={pending}
          request={request}
          onRefuse={() => setAsking("refuse")}
          onStep={step}
        />
      ) : null}
      {request.mayAnswerExtra ? (
        <ExtraAnswer
          key={request.recordVersion}
          locale={locale}
          pending={pending}
          request={request}
          onRefuse={() => setAsking("refuse-extra")}
          onStep={step}
        />
      ) : null}
      {request.mayWithdraw || request.mayCallOff || request.maySendBack ? (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["withdraw", request.mayWithdraw, copy.withdraw],
              ["call-off", request.mayCallOff, copy.callOff],
              ["send-back", request.maySendBack, copy.sendBack],
            ] as const
          ).map(([id, may, label]) =>
            may ? (
              <Button
                key={id}
                type="button"
                className={tapClass}
                disabled={pending}
                variant="outline"
                onClick={() => setAsking(id)}
              >
                {label}
              </Button>
            ) : null,
          )}
        </div>
      ) : null}
      <OvertimeHistory locale={locale} steps={request.history} />

      {withWords ? (
        <ReasonDialog
          action={withWords.action}
          hint={withWords.hint}
          locale={locale}
          title={withWords.action}
          onClose={() => setAsking(null)}
          onSend={withWords.send}
        />
      ) : null}
      <AlertDialog open={asking === "withdraw"} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.withdrawTitle}</AlertDialogTitle>
            <AlertDialogDescription>{copy.withdrawText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={tapClass}>{copy.close}</AlertDialogCancel>
            <AlertDialogAction className={tapClass} onClick={() => void withdraw()}>
              {copy.withdraw}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** What was agreed beside what attendance shows, and what counts. */
function Compared({ request, locale }: { readonly request: OvertimeRequest; readonly locale: DashboardLocale }) {
  const copy = companyOvertimeCopy[locale];
  const { hours, attendance } = request;
  const attendancePage = request.place
    ? dayPage(request.place, request.day)
    : request.readsAttendance
      ? `/dashboard/company/attendance/${request.person.id}?month=${request.day.slice(0, 7)}`
      : null;
  const withNight = (minutes: number, night: number) => (
    <>
      {timeText(minutes, locale)}
      {night > 0 ? (
        <span className="text-muted-foreground block text-xs">
          {fill(copy.nightPart, { time: timeText(night, locale) })}
        </span>
      ) : null}
    </>
  );
  return (
    <PageSection title={copy.compared}>
      <div className="grid gap-4">
        {hours.status !== "done" ? (
          <p className="text-sm">{copy.statusLines[hours.status]}</p>
        ) : attendance?.status !== "present" ? (
          <p className="text-sm">{copy.absentLine}</p>
        ) : (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {attendance.cameAt && attendance.leftAt ? (
              <Fact label={copy.attendanceTimes}>{clockRange(attendance.cameAt, attendance.leftAt, locale)}</Fact>
            ) : null}
            <Fact label={copy.agreedTime}>{timeText(hours.agreed, locale)}</Fact>
            <Fact label={copy.countedTime}>{withNight(hours.counted, hours.countedNight)}</Fact>
            {hours.extra > 0 && hours.extraState ? (
              <Fact label={copy.extraTime}>
                {joinFacts([timeText(hours.extra, locale), copy.extraStates[hours.extraState]], locale)}
              </Fact>
            ) : null}
            <Fact label={copy.countsAs}>
              <strong>{timeText(hours.total, locale)}</strong>
            </Fact>
          </dl>
        )}
        {attendancePage ? (
          <Link
            className={buttonVariants({ variant: "outline", className: `${tapClass} w-fit` })}
            href={attendancePage}
            prefetch={false}
          >
            {copy.openAttendance}
          </Link>
        ) : null}
      </div>
    </PageSection>
  );
}

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

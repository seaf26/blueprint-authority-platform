"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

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
import { type LeaveRequest, nameOf, requestUrl } from "@/lib/company/leave";
import { dayText, momentText, PAPER_FILE_TYPES, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays, leaveError } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../../../people/form-parts";
import { isPaperFile, sendPaper } from "../../ask-dialog";
import { rangeText, StateBadge, TaskList } from "../../leave-parts";
import { HrAnswer, ManagerAnswer } from "./answer-parts";
import { EndEarlyDialog } from "./end-early-dialog";
import { ReasonDialog } from "./reason-dialog";

type Asking = "refuse" | "cancel" | "end-early" | "withdraw" | "remove-paper";

export function RequestWorkspace({
  initial,
  locale,
}: {
  readonly initial: LeaveRequest;
  readonly locale: DashboardLocale;
}) {
  const copy = companyLeaveCopy[locale];
  const router = useRouter();
  const [request, setRequest] = useState(initial);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => setRequest(initial), [initial]);

  /** Sends one step. The answer is the request as it now is; a problem comes back as a sentence. */
  async function step(action: string, body: Record<string, unknown>, done: string): Promise<string | null> {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<LeaveRequest>(`${requestUrl(request.id)}/${action}`, "POST", {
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
    if (result.code === "VERSION_CONFLICT" || result.status === 404) router.refresh();
    return leaveError(copy, result.status, result.code);
  }

  /** The steps asked about in a small window without a field. */
  async function plain(action: "withdraw" | "remove-paper", done: string) {
    setAsking(null);
    const problem = await step(action, {}, done);
    if (problem) setMessage({ kind: "error", text: problem });
  }

  async function addPaper(file: File | undefined) {
    if (!file) return;
    if (!isPaperFile(file)) return setMessage({ kind: "error", text: copy.errors.badFile });
    setPending(true);
    setMessage(null);
    const result = await sendPaper(request, file);
    setPending(false);
    if (result.ok) {
      setRequest(result.data);
      return setMessage({ kind: "ok", text: copy.paperAdded });
    }
    if (result.code === "VERSION_CONFLICT") router.refresh();
    setMessage({
      kind: "error",
      text: result.status === 422 ? copy.errors.badFile : leaveError(copy, result.status, result.code),
    });
  }

  const answerTitle =
    request.state === "refused"
      ? copy.theySaid
      : request.state === "cancelled"
        ? copy.cancelledWhy
        : fill(copy.shorterWhy, { day: dayText(request.askedLastDay, locale) });
  // Refusing is already offered next to the answer.
  const mayCancel = request.mayCancel && !request.mayRefuse;
  const later = request.mayWithdraw || mayCancel || request.mayEndEarly;

  return (
    <>
      <MessageLine message={message} />
      <PageSection title={copy.facts} action={<StateBadge locale={locale} state={request.state} />}>
        <div className="grid gap-4">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Fact label={copy.dates}>{rangeText(request.firstDay, request.lastDay, locale)}</Fact>
            <Fact label={copy.number}>{leaveDays(request.days, locale)}</Fact>
            {request.type ? <Fact label={copy.type}>{nameOf(request.type, locale)}</Fact> : null}
            <Fact label={copy.coveredBy}>{request.cover ? nameOf(request.cover, locale) : copy.nobody}</Fact>
            <Fact label={copy.asked}>
              {joinFacts(
                [
                  momentText(request.askedAt, locale),
                  ...(request.enteredBy ? [fill(copy.askedByHr, { who: request.enteredBy })] : []),
                ],
                locale,
              )}
            </Fact>
            {/* Only the person and HR have a history line here, and only they may read a reason. */}
            {request.history.length > 0 ? <Fact label={copy.reason}>{request.reason ?? copy.noReason}</Fact> : null}
            {request.answer ? (
              <Fact label={answerTitle}>
                {request.answer}
                {request.closedBy && request.state !== "approved" ? (
                  <span className="text-muted-foreground block text-xs">{request.closedBy}</span>
                ) : null}
              </Fact>
            ) : null}
          </dl>
          {request.waitsFor.length > 0 ? (
            <p className="text-sm">
              <bdi>{fill(copy.waitsFor, { who: joinFacts(request.waitsFor, locale) })}</bdi>
            </p>
          ) : null}
          {request.paper || request.mayAddPaper ? (
            <div className="grid gap-2 border-t pt-4">
              <h3 className="text-sm font-semibold">{copy.paper}</h3>
              <p className="text-sm break-all">
                <bdi>{request.paper?.name ?? copy.noPaper}</bdi>
              </p>
              <div className="flex flex-wrap gap-2">
                {request.paper ? (
                  <a
                    className={buttonVariants({ variant: "outline", className: tapClass })}
                    href={`${requestUrl(request.id)}/paper`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {copy.openPaper}
                  </a>
                ) : null}
                {request.mayAddPaper ? (
                  <Button
                    type="button"
                    className={tapClass}
                    disabled={pending}
                    variant="outline"
                    onClick={() => picker.current?.click()}
                  >
                    {request.paper ? copy.replacePaper : copy.addPaper}
                  </Button>
                ) : null}
                {request.mayRemovePaper ? (
                  <Button
                    type="button"
                    className={tapClass}
                    disabled={pending}
                    variant="ghost"
                    onClick={() => setAsking("remove-paper")}
                  >
                    {copy.removePaper}
                  </Button>
                ) : null}
              </div>
              <input
                ref={picker}
                hidden
                accept={PAPER_FILE_TYPES.join(",")}
                aria-label={copy.addPaper}
                type="file"
                onChange={(event) => {
                  void addPaper(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <p className="text-muted-foreground text-xs">
                {request.isMe ? copy.paperHint : copy.paperHintHr} {copy.openingRecorded}
              </p>
            </div>
          ) : null}
        </div>
      </PageSection>

      {request.mayAgree ? (
        <ManagerAnswer
          locale={locale}
          pending={pending}
          request={request}
          onRefuse={() => setAsking("refuse")}
          onStep={step}
        />
      ) : request.tasks && request.tasks.length > 0 ? (
        <PageSection title={copy.tasksDue}>
          <TaskList locale={locale} tasks={request.tasks} />
        </PageSection>
      ) : null}
      {request.mayConfirm ? (
        <HrAnswer
          key={request.recordVersion}
          locale={locale}
          pending={pending}
          request={request}
          onRefuse={() => setAsking("refuse")}
          onStep={step}
        />
      ) : null}
      {request.otherMarks.length > 0 ? (
        <PageSection title={copy.otherMarks}>
          <div className="grid gap-3 text-sm">
            <p className="text-muted-foreground">{copy.otherMarksHint}</p>
            <ul className="grid gap-1">
              {request.otherMarks.map(({ day, status }) => (
                <li key={day}>{fill(copy.otherMarkLines[status], { day: dayText(day, locale) })}</li>
              ))}
            </ul>
            <Link
              className={buttonVariants({ variant: "outline", className: `${tapClass} w-fit` })}
              href={`/dashboard/company/attendance/${request.person.id}?month=${request.otherMarks[0].day.slice(0, 7)}`}
              prefetch={false}
            >
              {copy.openAttendance}
            </Link>
          </div>
        </PageSection>
      ) : null}
      {later ? (
        <div className="flex flex-wrap gap-2">
          {request.mayWithdraw ? (
            <Button
              type="button"
              className={tapClass}
              disabled={pending}
              variant="outline"
              onClick={() => setAsking("withdraw")}
            >
              {copy.withdraw}
            </Button>
          ) : null}
          {request.mayEndEarly ? (
            <Button
              type="button"
              className={tapClass}
              disabled={pending}
              variant="outline"
              onClick={() => setAsking("end-early")}
            >
              {copy.endEarly}
            </Button>
          ) : null}
          {mayCancel ? (
            <Button
              type="button"
              className={tapClass}
              disabled={pending}
              variant="outline"
              onClick={() => setAsking("cancel")}
            >
              {copy.cancelLeave}
            </Button>
          ) : null}
        </div>
      ) : null}
      {request.history.length > 0 ? <History locale={locale} request={request} /> : null}

      {asking === "refuse" || asking === "cancel" ? (
        <ReasonDialog
          action={asking === "refuse" ? copy.refuse : copy.cancelLeave}
          hint={asking === "refuse" ? copy.refuseHint : copy.cancelHint}
          locale={locale}
          title={asking === "refuse" ? copy.refuseTitle : copy.cancelTitle}
          onClose={() => setAsking(null)}
          onSend={(reason) => step(asking, { reason }, asking === "refuse" ? copy.refusedDone : copy.cancelledDone)}
        />
      ) : null}
      {asking === "end-early" ? (
        <EndEarlyDialog
          locale={locale}
          request={request}
          onClose={() => setAsking(null)}
          onSend={(body) => step("end-early", body, copy.endedDone)}
        />
      ) : null}
      <AlertDialog
        open={asking === "withdraw" || asking === "remove-paper"}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "remove-paper" ? copy.removePaper : copy.withdrawTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "remove-paper" ? copy.removePaperText : copy.withdrawText}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={tapClass}>{copy.close}</AlertDialogCancel>
            <AlertDialogAction
              className={tapClass}
              onClick={() =>
                asking === "remove-paper"
                  ? void plain("remove-paper", copy.paperRemoved)
                  : void plain("withdraw", copy.withdrawnDone)
              }
            >
              {asking === "remove-paper" ? copy.removePaper : copy.withdraw}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="break-words">
        <bdi>{children}</bdi>
      </dd>
    </div>
  );
}

/** Everything that happened, for the person and HR: who, when, and the words written with it. */
function History({ request, locale }: { readonly request: LeaveRequest; readonly locale: DashboardLocale }) {
  const copy = companyLeaveCopy[locale];
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer py-1 text-sm font-medium">{copy.history}</summary>
      <ul className="grid gap-3 pt-3 text-sm">
        {request.history.map((line) => {
          const details = line.details ?? {};
          const wording = copy.actions[line.action as keyof typeof copy.actions] ?? line.action;
          return (
            <li key={line.id} className="grid gap-0.5">
              <p>
                {fill(wording, {
                  days: typeof details.days === "number" ? leaveDays(details.days, locale) : "",
                  day: text(details.lastDay) ? dayText(text(details.lastDay), locale) : "",
                  range:
                    text(details.firstDay) && text(details.lastDay)
                      ? rangeText(text(details.firstDay), text(details.lastDay), locale)
                      : "",
                })}
              </p>
              {line.reason ? (
                <p className="break-words">
                  <bdi>{line.reason}</bdi>
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs">
                <bdi>{joinFacts([line.by ?? copy.someone, momentText(line.at, locale)], locale)}</bdi>
              </p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

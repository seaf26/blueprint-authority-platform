"use client";

import { type ReactNode, useState } from "react";

import { useRouter } from "next/navigation";

import { Plus } from "lucide-react";

import { Fold } from "@/components/app/fold";
import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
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
import {
  type Choice,
  dayText,
  momentText,
  type PersonCorrection,
  type PersonPaper,
  type PersonRecord,
  paperName,
  type SendResult,
  sendPeople,
} from "@/lib/company/people";
import { type CompanyPeopleCopy, companyPeopleCopy, peopleError } from "@/lib/i18n/company-people-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { fieldClass, type Message, MessageLine, tapClass } from "../form-parts";
import { PersonForm } from "../person-form";
import { PaperForm, type PaperTask } from "./paper-form";

type Task = { do: "person" } | { do: "paper"; paper: PaperTask } | { do: "remove"; paper: PersonPaper };

const PAPER_STATUS: Record<PersonPaper["status"], { status: StatusKey; label: keyof CompanyPeopleCopy }> = {
  valid: { status: "approved", label: "statusValid" },
  ending: { status: "at-risk", label: "statusEnding" },
  ended: { status: "overdue", label: "statusEnded" },
  "no-date": { status: "approved", label: "statusValid" },
};

export function PersonWorkspace({
  locale,
  initial,
  projects,
  accounts,
}: {
  readonly locale: DashboardLocale;
  readonly initial: PersonRecord;
  readonly projects: readonly Choice[];
  readonly accounts: readonly Choice[];
}) {
  const copy = companyPeopleCopy[locale];
  const router = useRouter();
  const [record, setRecord] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [pending, setPending] = useState(false);
  const { person, canManage } = record;

  async function reload() {
    const response = await fetch(`/api/company/people/${person.id}`, {
      credentials: "same-origin",
      cache: "no-store",
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { data?: PersonRecord } | null;
    if (response?.ok && body?.data) setRecord(body.data);
  }

  function saved(next: PersonRecord, text: string) {
    setTask(null);
    setRecord(next);
    setMessage({ kind: "ok", text });
    // The name above and the lists HR picks from come from the server.
    router.refresh();
  }

  async function conflict(text: string) {
    setTask(null);
    setMessage({ kind: "error", text });
    await reload();
  }

  /** A press that sends at once and shows the new record, or says why not. Answers whether it was done. */
  async function run(send: () => Promise<SendResult<PersonRecord>>, okText: string): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    setMessage(null);
    const result = await send();
    setPending(false);
    if (result.ok) {
      saved(result.data, okText);
      return true;
    }
    setMessage({ kind: "error", text: peopleError(copy, result.status, result.code) });
    if (result.code === "VERSION_CONFLICT") await reload();
    return false;
  }

  const current = record.papers.filter((paper) => paper.isCurrent);
  const older = record.papers.filter((paper) => !paper.isCurrent);
  const details: { label: string; value: string | null }[] = [
    { label: copy.nameAr, value: person.nameAr },
    { label: copy.nameEn, value: person.nameEn },
    { label: copy.jobAr, value: person.jobAr },
    { label: copy.jobEn, value: person.jobEn },
    { label: copy.project, value: person.projectLabel ?? copy.noProject },
    { label: copy.startedOn, value: person.startedOn ? dayText(person.startedOn, locale) : null },
    ...(person.leftOn ? [{ label: copy.leftOn, value: dayText(person.leftOn, locale) }] : []),
    { label: copy.signIn, value: person.accountLabel ?? copy.noSignInChoice },
  ];

  return (
    <div className="grid gap-6">
      <MessageLine message={message} />

      <PageSection
        title={copy.papers}
        action={
          canManage ? (
            <Button type="button" className={tapClass} onClick={() => setTask({ do: "paper", paper: { do: "add" } })}>
              <Plus aria-hidden="true" />
              {copy.addPaper}
            </Button>
          ) : null
        }
      >
        <div className="grid gap-4">
          <p className="text-muted-foreground text-sm">
            {copy.papersPrivate.replace("{who}", record.isMe ? copy.you : copy.thePerson)}
          </p>
          {current.length === 0 ? <p className="text-sm">{copy.noPapers}</p> : null}
          <ul className="grid gap-3 md:grid-cols-2 empty:hidden">
            {current.map((paper) => (
              <PaperCard key={paper.id} locale={locale} paper={paper} onOpened={reload}>
                {canManage ? (
                  <>
                    <Button
                      type="button"
                      className={tapClass}
                      variant={paper.status === "valid" || paper.status === "no-date" ? "outline" : "default"}
                      onClick={() => setTask({ do: "paper", paper: { do: "renew", paper } })}
                    >
                      {copy.renew}
                    </Button>
                    <Button
                      type="button"
                      className={tapClass}
                      variant="outline"
                      onClick={() => setTask({ do: "paper", paper: { do: "edit", paper } })}
                    >
                      {copy.editPaper}
                    </Button>
                    <Button
                      type="button"
                      className={tapClass}
                      variant="ghost"
                      onClick={() => setTask({ do: "remove", paper })}
                    >
                      {copy.removePaper}
                    </Button>
                  </>
                ) : null}
              </PaperCard>
            ))}
          </ul>
          {older.length > 0 ? (
            <Fold title={copy.olderPapers}>
              <ul className="grid gap-3 md:grid-cols-2">
                {older.map((paper) => (
                  <PaperCard key={paper.id} locale={locale} paper={paper} onOpened={reload}>
                    {canManage ? (
                      <Button
                        type="button"
                        className={tapClass}
                        variant="ghost"
                        onClick={() => setTask({ do: "remove", paper })}
                      >
                        {copy.removePaper}
                      </Button>
                    ) : null}
                  </PaperCard>
                ))}
              </ul>
            </Fold>
          ) : null}
        </div>
      </PageSection>

      {record.isMe || record.corrections.length > 0 ? (
        <PageSection title={copy.corrections}>
          <div className="grid gap-4">
            {record.isMe ? (
              <AskForm
                copy={copy}
                pending={pending}
                onAsk={(text) =>
                  run(
                    () => sendPeople(`/api/company/people/${person.id}/corrections`, "POST", { message: text }),
                    copy.asked,
                  )
                }
              />
            ) : null}
            <ul className="grid gap-3 empty:hidden">
              {record.corrections.map((correction) => (
                <CorrectionItem
                  key={correction.id}
                  canManage={canManage}
                  correction={correction}
                  locale={locale}
                  pending={pending}
                  onDecide={(state, answer) =>
                    run(
                      () =>
                        sendPeople(`/api/company/people-corrections/${correction.id}/decide`, "POST", {
                          decision: { state, answer },
                          recordVersion: correction.recordVersion,
                        }),
                      copy.answered,
                    )
                  }
                />
              ))}
            </ul>
          </div>
        </PageSection>
      ) : null}

      <PageSection
        title={copy.details}
        action={
          canManage ? (
            <Button type="button" className={tapClass} variant="outline" onClick={() => setTask({ do: "person" })}>
              {copy.editPerson}
            </Button>
          ) : null
        }
      >
        <dl className="grid gap-4 sm:grid-cols-2">
          {details.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="text-sm font-medium break-words">
                <bdi className={value ? "" : "text-muted-foreground font-normal"}>{value ?? copy.notSet}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </PageSection>

      <PageSection title={copy.history}>
        <ol className="grid gap-3">
          {record.history.map((line) => (
            <li key={line.id} className="text-sm">
              <span className="block">{historyText(line, locale)}</span>
              <span className="text-muted-foreground block text-xs">{momentText(line.at, locale)}</span>
            </li>
          ))}
        </ol>
      </PageSection>

      {task?.do === "person" ? (
        <PersonForm
          accounts={accounts}
          locale={locale}
          person={person}
          projects={projects}
          onClose={() => setTask(null)}
          onConflict={(text) => void conflict(text)}
          onSaved={(next) => saved(next, copy.personSaved)}
        />
      ) : null}
      {task?.do === "paper" ? (
        <PaperForm
          locale={locale}
          personId={person.id}
          task={task.paper}
          onClose={() => setTask(null)}
          onConflict={(text) => void conflict(text)}
          onSaved={(next) => saved(next, copy.paperSaved)}
        />
      ) : null}
      <AlertDialog open={task?.do === "remove"} onOpenChange={(open) => !open && setTask(null)}>
        <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.confirmRemoveTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {task?.do === "remove" ? `${paperName(task.paper, locale)}. ` : ""}
              {copy.confirmRemove}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (task?.do !== "remove") return;
                const { id, recordVersion } = task.paper;
                void run(
                  () => sendPeople(`/api/company/people-papers/${id}/remove`, "POST", { recordVersion }),
                  copy.paperRemoved,
                );
              }}
            >
              {copy.removePaper}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function historyText(line: PersonRecord["history"][number], locale: DashboardLocale): string {
  const copy = companyPeopleCopy[locale];
  const paper = line.paperKind ? paperName({ kind: line.paperKind, title: line.paperTitle }, locale) : "";
  const fields = line.fields.map((field) => copy.fields[field] ?? field).join(copy.listJoin);
  // Replaced by functions, so a "$" in a typed name is not read as a pattern.
  return (copy.actions[line.action] ?? line.action)
    .replace("{by}", () => line.by ?? copy.someone)
    .replace("{paper}", () => paper)
    .replace("{fields}", () => fields);
}

function PaperCard({
  locale,
  paper,
  onOpened,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly paper: PersonPaper;
  /** An opening is a new line in the history below. */
  readonly onOpened: () => Promise<void>;
  readonly children?: ReactNode;
}) {
  const copy = companyPeopleCopy[locale];
  const [number, setNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function toggleNumber() {
    if (number !== null) return setNumber(null);
    setPending(true);
    setError(null);
    const result = await sendPeople<{ number: string }>(`/api/company/people-papers/${paper.id}/show-number`, "POST");
    setPending(false);
    if (!result.ok) return setError(peopleError(copy, result.status, result.code));
    setNumber(result.data.number);
    await onOpened();
  }

  const shown = PAPER_STATUS[paper.status];
  const when = paper.validUntil
    ? (paper.status === "ended" ? copy.endedOn : copy.validUntil).replace("{date}", dayText(paper.validUntil, locale))
    : copy.noEndDate;
  return (
    <li className="grid content-start gap-3 rounded-lg border px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold break-words">
            <bdi>{paperName(paper, locale)}</bdi>
          </p>
          {paper.title && paper.kind !== "other" ? (
            <p className="text-muted-foreground text-sm break-words">
              <bdi>{paper.title}</bdi>
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm">{when}</p>
          {paper.isSafety ? <p className="text-muted-foreground text-xs">{copy.safetyPaper}</p> : null}
        </div>
        {paper.isCurrent ? (
          <StatusBadge status={shown.status}>{copy[shown.label] as string}</StatusBadge>
        ) : (
          <StatusBadge status="pending">{copy.statusReplaced}</StatusBadge>
        )}
      </div>
      {number !== null ? (
        <p className="text-sm">
          {copy.number}:{" "}
          <bdi className="font-mono font-medium break-all select-all" dir="ltr">
            {number}
          </bdi>
        </p>
      ) : null}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {paper.fileName ? (
          <Button asChild className={tapClass} variant="outline">
            <a href={`/api/company/people-papers/${paper.id}/content`} rel="noreferrer" target="_blank">
              {copy.openFile}
            </a>
          </Button>
        ) : null}
        {paper.hasNumber ? (
          <Button
            type="button"
            className={tapClass}
            disabled={pending}
            variant="outline"
            onClick={() => void toggleNumber()}
          >
            {number === null ? copy.showNumber : copy.hideNumber}
          </Button>
        ) : null}
        {children}
      </div>
    </li>
  );
}

function AskForm({
  copy,
  pending,
  onAsk,
}: {
  readonly copy: CompanyPeopleCopy;
  readonly pending: boolean;
  readonly onAsk: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  return (
    <form
      className="grid gap-3"
      data-no-draft=""
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() === "" || pending) return;
        void onAsk(text.trim()).then((done) => done && setText(""));
      }}
    >
      <p className="text-muted-foreground text-sm">{copy.askHint}</p>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{copy.askLabel}</span>
        <textarea
          className={fieldClass}
          dir="auto"
          maxLength={1000}
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div>
        <Button type="submit" className={tapClass} disabled={pending || text.trim() === ""}>
          {copy.ask}
        </Button>
      </div>
    </form>
  );
}

function CorrectionItem({
  locale,
  correction,
  canManage,
  pending,
  onDecide,
}: {
  readonly locale: DashboardLocale;
  readonly correction: PersonCorrection;
  readonly canManage: boolean;
  readonly pending: boolean;
  readonly onDecide: (state: "done" | "refused", answer: string | null) => Promise<boolean>;
}) {
  const copy = companyPeopleCopy[locale];
  const [answer, setAnswer] = useState("");
  const [needReason, setNeedReason] = useState(false);
  const open = correction.state === "open";

  function decide(state: "done" | "refused") {
    const text = answer.trim();
    setNeedReason(state === "refused" && text === "");
    if (state === "refused" && text === "") return;
    void onDecide(state, text || null);
  }

  return (
    <li className="grid gap-3 rounded-lg border px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
            {correction.message}
          </p>
          <p className="text-muted-foreground text-xs">{momentText(correction.askedAt, locale)}</p>
        </div>
        <StatusBadge status={open ? "in-review" : correction.state === "done" ? "approved" : "pending"}>
          {open ? (canManage ? copy.waitingYou : copy.waiting) : correction.state === "done" ? copy.done : copy.refused}
        </StatusBadge>
      </div>
      {correction.answer ? (
        <p className="border-s-2 ps-3 text-sm break-words whitespace-pre-wrap" dir="auto">
          {correction.answer}
        </p>
      ) : null}
      {open && canManage ? (
        <div className="grid gap-3">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">{copy.answerLabel}</span>
            <textarea
              className={fieldClass}
              dir="auto"
              maxLength={500}
              rows={2}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
          </label>
          {needReason ? (
            <p className="text-destructive text-sm" role="alert">
              {copy.needReason}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className={tapClass} disabled={pending} onClick={() => decide("done")}>
              {copy.markDone}
            </Button>
            <Button
              type="button"
              className={tapClass}
              disabled={pending}
              variant="outline"
              onClick={() => decide("refused")}
            >
              {copy.refuse}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

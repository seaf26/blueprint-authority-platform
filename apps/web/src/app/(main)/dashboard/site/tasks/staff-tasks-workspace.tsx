"use client";

import { type FormEvent, useEffect, useState } from "react";

import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";
import { type StaffTask, type StaffTaskList, type StaffTasksCopy, staffTasksCopy } from "@/lib/site/staff-tasks";

import { FileDropInput } from "@/components/file-drop-input";
type Filter = "open" | "done" | "cancelled" | "all";
type LinkOption = { key: string; label: string; href: string };

const field = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const area = "min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm";

function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

function errorText(status: number, code: string | undefined, copy: StaffTasksCopy) {
  if (code === "VERSION_CONFLICT" || status === 409) return copy.conflict;
  if (code === "FORBIDDEN" || status === 403) return copy.forbidden;
  if (code === "VALIDATION_FAILED" || status === 422) return copy.invalid;
  return copy.failed;
}

/** A due date (YYYY-MM-DD) shown as that calendar day, whatever the viewer's clock says. */
function dayText(day: string, locale: DashboardLocale) {
  return formatProjectDate(`${day}T12:00:00Z`, locale, "UTC");
}

/** Open requests on this contract that a task can point to: whatever lists this person may read. */
async function linkOptions(projectId: string, contractId: string, copy: StaffTasksCopy): Promise<LinkOption[]> {
  const base = `/api/contracts/${encodeURIComponent(contractId)}`;
  const site = (anchor: string) =>
    `/dashboard/site?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}#${anchor}`;
  const read = async (path: string): Promise<Record<string, unknown>[]> => {
    try {
      const response = await fetch(`${base}/${path}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { status?: string; items?: unknown } | null;
      return response.ok && body?.status === "ready" && Array.isArray(body.items)
        ? (body.items as Record<string, unknown>[])
        : [];
    } catch {
      return [];
    }
  };
  const readData = async (path: string): Promise<Record<string, unknown>[]> => {
    try {
      const response = await fetch(`${base}/${path}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { data?: { items?: unknown } } | null;
      return response.ok && Array.isArray(body?.data?.items) ? (body.data.items as Record<string, unknown>[]) : [];
    } catch {
      return [];
    }
  };
  const [inspections, ncrs, rfis, toSend] = await Promise.all([
    read("site-inspections"),
    read("site-ncrs"),
    read("site-rfi-routing-options"),
    readData("site-inspections-to-send"),
  ]);
  const options: LinkOption[] = [];
  // The Resident Engineer's new requests and the engineer's own queue; one entry each.
  const seen = new Set<string>();
  for (const item of [...toSend, ...inspections]) {
    if (typeof item.id !== "string" || seen.has(item.id)) continue;
    seen.add(item.id);
    const number = typeof item.inspection_number === "number" ? ` ${item.inspection_number}` : "";
    options.push({
      key: `ir:${item.id}`,
      label: `${copy.linkInspection}${number} · ${String(item.activity ?? "").slice(0, 120)}`,
      href: site(`site-inspection-${item.id}`),
    });
  }
  for (const item of ncrs) {
    const id = (item.ref as { recordId?: unknown } | undefined)?.recordId;
    if (typeof id !== "string" || item.state !== "open") continue;
    options.push({
      key: `ncr:${id}`,
      label: `${copy.linkNcr} · ${String(item.description ?? "").slice(0, 120)}`,
      href: site(`site-ncr-${id}`),
    });
  }
  for (const item of rfis) {
    if (typeof item.id !== "string") continue;
    options.push({
      key: `rfi:${item.id}`,
      label: `${copy.linkRfi} · ${String(item.subject ?? "").slice(0, 120)}`,
      href: site(`site-rfi-${item.id}`),
    });
  }
  return options;
}

export function StaffTasksWorkspace({
  locale,
  timeZone,
  projectId,
  contractId,
  initial,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  contractId: string;
  initial: StaffTaskList;
}) {
  const copy = staffTasksCopy[locale];
  const [list, setList] = useState(initial);
  const [filter, setFilter] = useState<Filter>("open");
  const [giving, setGiving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const base = `/api/contracts/${encodeURIComponent(contractId)}/staff-tasks`;

  async function reload() {
    const response = await fetch(base, { cache: "no-store" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { data?: StaffTaskList } | null;
    if (response?.ok && body?.data) setList(body.data);
  }

  /** Sends one change; on success the list from the answer replaces the one on screen. */
  async function send(
    url: string,
    method: "POST" | "PUT",
    payload: Record<string, unknown>,
  ): Promise<StaffTaskList | null> {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as {
        code?: string;
        data?: StaffTaskList & { taskId?: string };
      } | null;
      if (response.ok && body?.data) {
        setList(body.data);
        return body.data;
      }
      setMessage(errorText(response.status, body?.code, copy));
      if (response.status === 409) await reload();
      return null;
    } catch {
      setMessage(copy.failed);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function upload(taskId: string, file: File): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const response = await fetch(`${base}/${encodeURIComponent(taskId)}/files`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrfToken(), "Idempotency-Key": crypto.randomUUID() },
        body: form,
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (!response.ok) {
        if (body?.status === "limit-reached") setMessage(copy.fileLimit);
        else if (response.status === 422) setMessage(copy.fileInvalid);
        else setMessage(errorText(response.status, undefined, copy));
        return false;
      }
      await reload();
      return true;
    } catch {
      setMessage(copy.failed);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const shown = list.tasks.filter((task) => filter === "all" || task.status === filter);
  const counts = {
    open: list.tasks.filter((task) => task.status === "open").length,
    done: list.tasks.filter((task) => task.status === "done").length,
    cancelled: list.tasks.filter((task) => task.status === "cancelled").length,
    all: list.tasks.length,
  };

  return (
    <div className="flex flex-col gap-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <PageHeader
        locale={locale}
        title={copy.pageTitle}
        description={list.canGive ? copy.introManager : copy.introStaff}
        actions={
          list.canGive && !giving ? (
            <Button type="button" onClick={() => setGiving(true)}>
              {copy.give}
            </Button>
          ) : null
        }
      />
      {message ? (
        <p
          role="status"
          className={
            message === copy.given
              ? "text-sm text-emerald-700 dark:text-emerald-400"
              : "text-sm text-red-700 dark:text-red-400"
          }
        >
          {message}
        </p>
      ) : null}
      {list.canGive && giving ? (
        <GiveForm
          copy={copy}
          list={list}
          projectId={projectId}
          contractId={contractId}
          busy={busy}
          onClose={() => setGiving(false)}
          onGive={async (payload, file) => {
            const result = await send(base, "POST", payload);
            const taskId = (result as { taskId?: string } | null)?.taskId;
            if (result && taskId && file) await upload(taskId, file);
            if (result) {
              setGiving(false);
              setFilter("open");
              setMessage(copy.given);
            }
          }}
        />
      ) : null}
      <fieldset className="flex flex-wrap gap-2 border-0 p-0" aria-label={copy.pageTitle}>
        {(["open", "done", "cancelled", "all"] as const).map((key) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={filter === key ? "default" : "outline"}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {copy.filter[key]} · {counts[key]}
          </Button>
        ))}
      </fieldset>
      {shown.length === 0 ? <p className="text-muted-foreground text-sm">{copy.empty[filter]}</p> : null}
      <ul className="flex flex-col gap-3">
        {shown.map((task) => (
          <li key={task.id}>
            <TaskCard
              task={task}
              copy={copy}
              locale={locale}
              timeZone={timeZone}
              showAssignee={list.canGive}
              busy={busy}
              fileHref={(fileVersionId) =>
                `${base}/${encodeURIComponent(task.id)}/files/${encodeURIComponent(fileVersionId)}`
              }
              onChange={(payload) =>
                send(`${base}/${encodeURIComponent(task.id)}`, "PUT", { ...payload, recordVersion: task.recordVersion })
              }
              onUpload={(file) => upload(task.id, file)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function GiveForm({
  copy,
  list,
  projectId,
  contractId,
  busy,
  onClose,
  onGive,
}: {
  copy: StaffTasksCopy;
  list: StaffTaskList;
  projectId: string;
  contractId: string;
  busy: boolean;
  onClose: () => void;
  onGive: (payload: Record<string, unknown>, file: File | null) => Promise<void>;
}) {
  const [person, setPerson] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [due, setDue] = useState("");
  const [linkKey, setLinkKey] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [options, setOptions] = useState<LinkOption[]>([]);

  useEffect(() => {
    let live = true;
    void linkOptions(projectId, contractId, copy).then((found) => {
      if (live) setOptions(found);
    });
    return () => {
      live = false;
    };
  }, [projectId, contractId, copy]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const link = options.find((option) => option.key === linkKey);
    void onGive(
      {
        assigneeAccountId: person,
        title: title.trim(),
        notes: notes.trim() === "" ? null : notes.trim(),
        dueDate: due === "" ? null : due,
        link: link ? { label: link.label.slice(0, 200), href: link.href } : null,
      },
      file,
    );
  }

  return (
    <Card>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {copy.person}
            <select className={field} required value={person} onChange={(event) => setPerson(event.target.value)}>
              <option value="">{copy.pickPerson}</option>
              {list.staff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {copy.due}
            <input
              className={field}
              type="date"
              min={list.today}
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
            {copy.title}
            <input
              className={field}
              required
              maxLength={200}
              placeholder={copy.titleHint}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              dir="auto"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
            {copy.notes}
            <textarea
              className={area}
              maxLength={4000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              dir="auto"
            />
          </label>
          {options.length > 0 ? (
            <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
              {copy.link}
              <select className={field} value={linkKey} onChange={(event) => setLinkKey(event.target.value)}>
                <option value="">{copy.noLink}</option>
                {options.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
            {copy.file}
            <FileDropInput type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy || person === "" || title.trim() === ""}>
              {busy ? copy.sending : copy.send}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {copy.close}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function TaskCard({
  task,
  copy,
  locale,
  timeZone,
  showAssignee,
  busy,
  fileHref,
  onChange,
  onUpload,
}: {
  task: StaffTask;
  copy: StaffTasksCopy;
  locale: DashboardLocale;
  timeZone: string;
  showAssignee: boolean;
  busy: boolean;
  fileHref: (fileVersionId: string) => string;
  onChange: (payload: Record<string, unknown>) => Promise<StaffTaskList | null>;
  onUpload: (file: File) => Promise<boolean>;
}) {
  const [finishing, setFinishing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [note, setNote] = useState("");
  const [movingDue, setMovingDue] = useState(false);
  const [due, setDue] = useState(task.dueDate ?? "");
  const brief = task.files.filter((file) => file.kind === "brief");
  const result = task.files.filter((file) => file.kind === "result");

  return (
    <Card id={`staff-task-${task.id}`} className={task.late ? "border-red-400 dark:border-red-700" : undefined}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <p className="text-muted-foreground text-xs">{interpolate(copy.number, { number: task.number })}</p>
            <h2 className="text-base font-semibold" dir="auto">
              {task.title}
            </h2>
            <p className="text-muted-foreground text-sm">
              {showAssignee
                ? interpolate(copy.to, { name: task.assignee.name })
                : interpolate(copy.from, { name: task.givenBy.name })}
              {task.dueDate ? ` · ${interpolate(copy.dueOn, { date: dayText(task.dueDate, locale) })}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {task.late ? <Badge variant="destructive">{copy.late}</Badge> : null}
            <Badge variant={task.status === "open" ? "secondary" : "outline"}>{copy.status[task.status]}</Badge>
          </div>
        </div>
        {task.notes ? (
          <p className="text-sm whitespace-pre-line" dir="auto">
            {task.notes}
          </p>
        ) : null}
        {task.link ? (
          <Link className="text-sm font-medium underline underline-offset-4" href={task.link.href} dir="auto">
            {interpolate(copy.openLink, { label: task.link.label })}
          </Link>
        ) : null}
        <FileList title={copy.filesBrief} files={brief} href={fileHref} />
        {task.status === "done" ? (
          <div className="bg-muted/50 rounded-md p-3 text-sm">
            <p className="font-medium">
              {task.doneAt
                ? interpolate(copy.doneOn, { date: formatProjectDateTime(task.doneAt, locale, timeZone) })
                : copy.status.done}
            </p>
            {task.doneNote ? (
              <p className="mt-1 whitespace-pre-line" dir="auto">
                <span className="text-muted-foreground">{copy.doneNote}: </span>
                {task.doneNote}
              </p>
            ) : null}
          </div>
        ) : null}
        <FileList title={copy.filesResult} files={result} href={fileHref} />

        {finishing ? (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {copy.doneNoteLabel}
              <textarea
                className={area}
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                dir="auto"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await onChange({ action: "done", note: note.trim() === "" ? null : note.trim() }))
                    setFinishing(false);
                }}
              >
                {copy.confirmDone}
              </Button>
              <Button type="button" variant="outline" onClick={() => setFinishing(false)}>
                {copy.close}
              </Button>
            </div>
          </div>
        ) : null}
        {movingDue ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {copy.due}
              <input className={field} type="date" value={due} onChange={(event) => setDue(event.target.value)} />
            </label>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (await onChange({ action: "due", dueDate: due === "" ? null : due })) setMovingDue(false);
              }}
            >
              {copy.saveDue}
            </Button>
            <Button type="button" variant="outline" onClick={() => setMovingDue(false)}>
              {copy.close}
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {task.canComplete && !finishing ? (
            <Button type="button" disabled={busy} onClick={() => setFinishing(true)}>
              {copy.markDone}
            </Button>
          ) : null}
          {task.canAddFile ? (
            <label className="border-input hover:bg-accent inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium">
              {uploading ? copy.uploading : copy.addFile}
              <input
                className="sr-only"
                type="file"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) {
                    setUploading(true);
                    void onUpload(file).finally(() => setUploading(false));
                  }
                }}
              />
            </label>
          ) : null}
          {task.canChangeDue && !movingDue ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setMovingDue(true)}>
              {copy.changeDue}
            </Button>
          ) : null}
          {task.canCancel ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void onChange({ action: "cancel" })}>
              {copy.cancelTask}
            </Button>
          ) : null}
          {task.canReopen ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void onChange({ action: "reopen" })}>
              {copy.reopen}
            </Button>
          ) : null}
        </div>
        {task.history.length > 0 ? (
          <details className="text-sm">
            <summary className="text-muted-foreground cursor-pointer">{copy.history}</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {task.history.map((entry) => (
                <li key={`${entry.action}-${entry.at}`} className="text-muted-foreground">
                  {(copy.actions as Record<string, string>)[entry.action] ?? entry.action} · {entry.by} ·{" "}
                  {formatProjectDateTime(entry.at, locale, timeZone)}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}

function FileList({
  title,
  files,
  href,
}: {
  title: string;
  files: StaffTask["files"];
  href: (fileVersionId: string) => string;
}) {
  if (files.length === 0) return null;
  return (
    <div className="text-sm">
      <p className="text-muted-foreground">{title}</p>
      <ul className="flex flex-col gap-1">
        {files.map((file) => (
          <li key={file.fileVersionId}>
            <a className="underline underline-offset-4" href={href(file.fileVersionId)} download dir="auto">
              {file.filename}
            </a>
            <span className="text-muted-foreground"> · {file.by}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

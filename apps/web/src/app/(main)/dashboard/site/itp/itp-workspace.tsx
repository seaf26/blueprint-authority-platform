"use client";

import { useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { Label as Text2, WorkItemOption } from "@/lib/site/forms/site-forms";
import { projectDay } from "@/lib/site/forms/site-forms";
import {
  checkText,
  DISCIPLINE_TEXT,
  FREQUENCY_TEXT,
  frequencyText,
  ITP_DISCIPLINES,
  ITP_FREQUENCIES,
  ITP_PARTIES,
  ITP_POINTS,
  ITP_SCOPES,
  type ItpCompliance,
  type ItpComplianceLine,
  type ItpCopy,
  type ItpLine,
  type ItpOverview,
  type ItpPlan,
  itpCopy,
  itpHref,
  lineInput,
  newLineKey,
  PARTY_TEXT,
  POINT_LETTER,
  POINT_TEXT,
  SCOPE_TEXT,
  scopeText,
} from "@/lib/site/itp";

const selectClass = "min-h-9 w-full rounded-md border bg-background px-3 py-1 text-sm";
const PRINT = "/dashboard/site/records/print";

type FormOption = { type: string; code: string; title: Text2 };
type CallResult = { ok: true; plan: ItpPlan } | { ok: false; code: string };

function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

async function call(method: "POST" | "PUT", url: string, body: Record<string, unknown> | null): Promise<CallResult> {
  try {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
      body: body === null ? undefined : JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as { code?: string; data?: ItpPlan } | null;
    if (response.ok && payload?.data) return { ok: true, plan: payload.data };
    return { ok: false, code: payload?.code ?? (response.status === 403 ? "FORBIDDEN" : "REQUEST_FAILED") };
  } catch {
    return { ok: false, code: "REQUEST_FAILED" };
  }
}

function errorText(code: string, copy: ItpCopy) {
  if (code === "FORBIDDEN") return copy.forbidden;
  if (code === "VERSION_CONFLICT" || code === "PLAN_ISSUED") return copy.conflict;
  if (code === "VALIDATION_FAILED") return copy.invalid;
  if (code === "PLAN_EMPTY") return copy.empty;
  return copy.failed;
}

function blankLine(): ItpLine {
  return {
    key: newLineKey(),
    discipline: "Structural",
    scope: "discipline",
    workItemId: null,
    workItemCode: null,
    codePrefix: null,
    activity: "",
    check: "inspection",
    frequency: "once",
    every: null,
    point: "hold",
    specRef: "",
    criteria: "",
    responsible: "consultant",
    dueWithinDays: null,
  };
}

function StatusBadge({ line, copy, locale }: { line: ItpComplianceLine; copy: ItpCopy; locale: DashboardLocale }) {
  if (line.status === "done") return <Badge variant="secondary">{copy.statusDone}</Badge>;
  if (line.status === "notStarted") return <Badge variant="outline">{copy.statusNotStarted}</Badge>;
  return (
    <span className="flex flex-col gap-1">
      <Badge variant="destructive">{line.overdue ? copy.summaryOverdue : copy.statusMissing}</Badge>
      {line.dueDate ? (
        <span className="text-muted-foreground text-xs" dir="ltr" lang={locale}>
          {line.overdue ? copy.overdueSince : copy.dueBy} {line.dueDate}
        </span>
      ) : null}
    </span>
  );
}

/** Compliance, plan, the consultant's draft editor and earlier versions of one contract's ITP (spec 341). */
export function ItpWorkspace({
  locale,
  projectId,
  contractId,
  overview,
  compliance,
  workItems,
  forms,
  timeZone,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  overview: ItpOverview;
  compliance: ItpCompliance;
  workItems: WorkItemOption[];
  forms: FormOption[];
  timeZone: string;
}) {
  const copy = itpCopy[locale];
  const router = useRouter();
  const formTitles = useMemo(() => Object.fromEntries(forms.map((form) => [form.type, form.title])), [forms]);
  const [draft, setDraft] = useState<ItpPlan | null>(overview.draft);
  const [title, setTitle] = useState(overview.draft?.title ?? "");
  const [lines, setLines] = useState<ItpLine[]>(overview.draft?.lines ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const current = overview.current;
  const base = `/api/contracts/${contractId}/site-itp`;

  const update = (index: number, change: Partial<ItpLine>) =>
    setLines((all) => all.map((line, at) => (at === index ? { ...line, ...change } : line)));

  async function startDraft() {
    setBusy(true);
    setMessage(null);
    const result = await call("POST", base, null);
    setBusy(false);
    if (!result.ok) return setMessage({ text: errorText(result.code, copy), error: true });
    setDraft(result.plan);
    setTitle(result.plan.title);
    setLines(result.plan.lines);
  }

  async function save(): Promise<ItpPlan | null> {
    if (!draft) return null;
    setBusy(true);
    setMessage(null);
    const result = await call("PUT", `${base}/${draft.id}`, {
      recordVersion: draft.recordVersion,
      title,
      lines: lines.map(lineInput),
    });
    setBusy(false);
    if (!result.ok) {
      setMessage({ text: errorText(result.code, copy), error: true });
      return null;
    }
    setDraft(result.plan);
    setLines(result.plan.lines);
    setMessage({ text: copy.saved, error: false });
    return result.plan;
  }

  async function issue() {
    if (!window.confirm(copy.issueConfirm)) return;
    const saved = await save();
    if (!saved) return;
    setBusy(true);
    const result = await call("POST", `${base}/${saved.id}/issue`, { recordVersion: saved.recordVersion });
    setBusy(false);
    if (!result.ok) return setMessage({ text: errorText(result.code, copy), error: true });
    setDraft(null);
    setMessage({ text: copy.issued, error: false });
    router.refresh();
  }

  const summary = compliance.summary;
  const tiles: { label: string; value: number; tone: string }[] = [
    { label: copy.summaryDone, value: summary.done, tone: "" },
    { label: copy.summaryMissing, value: summary.missing, tone: summary.missing > 0 ? "text-destructive" : "" },
    { label: copy.summaryOverdue, value: summary.overdue, tone: summary.overdue > 0 ? "text-destructive" : "" },
    { label: copy.summaryNotStarted, value: summary.notStarted, tone: "" },
  ];

  return (
    <div className="flex flex-col gap-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{current?.title ?? copy.pageTitle}</CardTitle>
          <CardDescription>{copy.intro}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {current ? (
            <p className="text-sm">
              {copy.version} {current.version} · {copy.issuedBy} {current.issuedBy ?? ""}
              {current.issuedByCompany ? ` (${current.issuedByCompany})` : ""} · {copy.issuedOn}{" "}
              <bdi dir="ltr">{projectDay(current.issuedAt, timeZone)}</bdi>
            </p>
          ) : (
            <p className="text-muted-foreground text-sm">{overview.canEdit ? copy.noPlanEditor : copy.noPlan}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {current ? (
              <Button asChild variant="outline">
                <Link href={itpHref(PRINT, projectId, contractId, { kind: "itp", id: current.id })}>{copy.print}</Link>
              </Button>
            ) : null}
            {overview.canEdit && !draft ? (
              <Button type="button" onClick={startDraft} disabled={busy}>
                {current ? copy.startDraft : copy.startFirst}
              </Button>
            ) : null}
          </div>
          {message && !draft ? (
            <p className={message.error ? "text-destructive text-sm" : "text-sm"} role="status">
              {message.text}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {compliance.plan ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.compliance}</CardTitle>
            <CardDescription>
              {copy.today} <bdi dir="ltr">{compliance.today}</bdi>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {tiles.map((tile) => (
                <div key={tile.label} className="rounded-lg border p-3">
                  <p className="text-muted-foreground text-xs">{tile.label}</p>
                  <p className={`text-2xl font-semibold tabular-nums ${tile.tone}`}>{tile.value}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-start text-xs">
                    <th className="p-2 text-start">{copy.colNo}</th>
                    <th className="p-2 text-start">{copy.colActivity}</th>
                    <th className="p-2 text-start">{copy.colScope}</th>
                    <th className="p-2 text-start">{copy.colCheck}</th>
                    <th className="p-2 text-start">{copy.colFrequency}</th>
                    <th className="p-2 text-start">{copy.colPoint}</th>
                    <th className="p-2 text-end">{copy.colRequired}</th>
                    <th className="p-2 text-end">{copy.colDone}</th>
                    <th className="p-2 text-end">{copy.colPending}</th>
                    <th className="p-2 text-start">{copy.colStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  {compliance.lines.map((line, index) => (
                    <tr key={line.key} className="border-b align-top">
                      <td className="p-2 tabular-nums">{index + 1}</td>
                      <td className="p-2">
                        <bdi dir="auto">{line.activity}</bdi>
                        {line.frequency === "perVolume" || line.frequency === "eachPour" ? (
                          <span className="text-muted-foreground block text-xs">
                            <bdi dir="ltr">{line.poured} m³</bdi> {copy.poured} · {line.pours}
                          </span>
                        ) : null}
                      </td>
                      <td className="p-2">
                        <bdi dir="ltr">{scopeText(line, locale)}</bdi>
                      </td>
                      <td className="p-2">{checkText(line.check, formTitles, locale)}</td>
                      <td className="p-2">{frequencyText(line, locale)}</td>
                      <td className="p-2" title={POINT_TEXT[line.point][locale]}>
                        {POINT_LETTER[line.point]}
                      </td>
                      <td className="p-2 text-end tabular-nums">{line.required}</td>
                      <td className="p-2 text-end tabular-nums">{line.done}</td>
                      <td className="p-2 text-end tabular-nums">{line.pending}</td>
                      <td className="p-2">
                        <StatusBadge line={line} copy={copy} locale={locale} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {overview.canEdit && draft ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {copy.draftTitle} — {copy.version} {draft.version}
            </CardTitle>
            <CardDescription>{copy.draftHint}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 text-sm">
              {copy.planTitle}
              <input
                className={selectClass}
                value={title}
                maxLength={200}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            {lines.map((line, index) => (
              <fieldset key={line.key} className="grid gap-3 rounded-lg border p-3 md:grid-cols-4">
                <legend className="px-1 text-sm font-medium">
                  {index + 1}. {line.activity || "—"}
                </legend>
                <label className="flex flex-col gap-1 text-sm md:col-span-2">
                  {copy.activity}
                  <input
                    className={selectClass}
                    value={line.activity}
                    maxLength={300}
                    onChange={(event) => update(index, { activity: event.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {copy.discipline}
                  <select
                    className={selectClass}
                    value={line.discipline}
                    onChange={(event) => update(index, { discipline: event.target.value })}
                  >
                    {ITP_DISCIPLINES.map((one) => (
                      <option key={one} value={one}>
                        {DISCIPLINE_TEXT[one][locale]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {copy.scope}
                  <select
                    className={selectClass}
                    value={line.scope}
                    onChange={(event) => update(index, { scope: event.target.value as ItpLine["scope"] })}
                  >
                    {ITP_SCOPES.map((one) => (
                      <option key={one} value={one}>
                        {SCOPE_TEXT[one][locale]}
                      </option>
                    ))}
                  </select>
                </label>
                {line.scope === "line" ? (
                  <label className="flex flex-col gap-1 text-sm md:col-span-2">
                    {copy.boqLine}
                    <select
                      className={selectClass}
                      value={line.workItemId ?? ""}
                      onChange={(event) => {
                        const item = workItems.find((one) => one.id === event.target.value);
                        update(index, { workItemId: item?.id ?? null, workItemCode: item?.code ?? null });
                      }}
                    >
                      <option value="">{copy.pickBoq}</option>
                      {workItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.code} — {item.description}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {line.scope === "prefix" ? (
                  <label className="flex flex-col gap-1 text-sm">
                    {copy.codePrefix}
                    <input
                      className={selectClass}
                      dir="ltr"
                      value={line.codePrefix ?? ""}
                      maxLength={40}
                      onChange={(event) => update(index, { codePrefix: event.target.value })}
                    />
                  </label>
                ) : null}
                <label className="flex flex-col gap-1 text-sm">
                  {copy.check}
                  <select
                    className={selectClass}
                    value={line.check}
                    onChange={(event) => update(index, { check: event.target.value })}
                  >
                    <option value="inspection">{copy.inspection}</option>
                    {forms.map((form) => (
                      <option key={form.type} value={form.type}>
                        {form.code} — {form.title[locale] || form.title.en}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {copy.frequency}
                  <select
                    className={selectClass}
                    value={line.frequency}
                    onChange={(event) => {
                      const frequency = event.target.value as ItpLine["frequency"];
                      const needsEvery = frequency === "perVolume" || frequency === "everyDays";
                      update(index, {
                        frequency,
                        every: needsEvery ? (line.every ?? (frequency === "perVolume" ? 50 : 7)) : null,
                      });
                    }}
                  >
                    {ITP_FREQUENCIES.map((one) => (
                      <option key={one} value={one}>
                        {FREQUENCY_TEXT[one][locale]}
                      </option>
                    ))}
                  </select>
                </label>
                {line.frequency === "perVolume" || line.frequency === "everyDays" ? (
                  <label className="flex flex-col gap-1 text-sm">
                    {copy.every} ({line.frequency === "perVolume" ? copy.everyVolume : copy.everyDays})
                    <input
                      className={selectClass}
                      type="number"
                      dir="ltr"
                      min={line.frequency === "perVolume" ? 0.01 : 1}
                      step={line.frequency === "perVolume" ? "0.01" : "1"}
                      value={line.every ?? ""}
                      onChange={(event) =>
                        update(index, { every: event.target.value === "" ? null : Number(event.target.value) })
                      }
                    />
                  </label>
                ) : null}
                <label className="flex flex-col gap-1 text-sm">
                  {copy.point}
                  <select
                    className={selectClass}
                    value={line.point}
                    onChange={(event) => update(index, { point: event.target.value as ItpLine["point"] })}
                  >
                    {ITP_POINTS.map((one) => (
                      <option key={one} value={one}>
                        {POINT_LETTER[one]} — {POINT_TEXT[one][locale]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {copy.responsible}
                  <select
                    className={selectClass}
                    value={line.responsible}
                    onChange={(event) => update(index, { responsible: event.target.value as ItpLine["responsible"] })}
                  >
                    {ITP_PARTIES.map((one) => (
                      <option key={one} value={one}>
                        {PARTY_TEXT[one][locale]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm" title={copy.dueWithinHint}>
                  {copy.dueWithinDays}
                  <input
                    className={selectClass}
                    type="number"
                    dir="ltr"
                    min={0}
                    max={365}
                    step="1"
                    value={line.dueWithinDays ?? ""}
                    onChange={(event) =>
                      update(index, {
                        dueWithinDays: event.target.value === "" ? null : Math.trunc(Number(event.target.value)),
                      })
                    }
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {copy.specRef}
                  <input
                    className={selectClass}
                    value={line.specRef}
                    maxLength={200}
                    onChange={(event) => update(index, { specRef: event.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm md:col-span-3">
                  {copy.criteria}
                  <textarea
                    className={selectClass}
                    rows={2}
                    value={line.criteria}
                    maxLength={1000}
                    onChange={(event) => update(index, { criteria: event.target.value })}
                  />
                </label>
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLines((all) => all.filter((_, at) => at !== index))}
                  >
                    {copy.removeLine}
                  </Button>
                </div>
              </fieldset>
            ))}
            <p className="text-muted-foreground text-xs">{copy.dueWithinHint}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setLines((all) => [...all, blankLine()])}>
                {copy.addLine}
              </Button>
              <Button type="button" variant="outline" onClick={save} disabled={busy}>
                {busy ? copy.saving : copy.save}
              </Button>
              <Button asChild variant="outline">
                <Link href={itpHref(PRINT, projectId, contractId, { kind: "itp", id: draft.id })}>
                  {copy.printDraft}
                </Link>
              </Button>
              <Button type="button" onClick={issue} disabled={busy || lines.length === 0}>
                {copy.issue}
              </Button>
            </div>
            {message ? (
              <p className={message.error ? "text-destructive text-sm" : "text-sm"} role="status">
                {message.text}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {overview.history.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.history}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {overview.history.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3">
                  <span>
                    {copy.version} {item.version}
                  </span>
                  <Badge variant={item.state === "issued" ? "secondary" : "outline"}>
                    {item.state === "issued" ? copy.current : copy.superseded}
                  </Badge>
                  <span className="text-muted-foreground">
                    {item.issuedBy ?? ""} · <bdi dir="ltr">{projectDay(item.issuedAt, timeZone)}</bdi>
                  </span>
                  <Link
                    className="underline"
                    href={itpHref(PRINT, projectId, contractId, { kind: "itp", id: item.id })}
                  >
                    {copy.print}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

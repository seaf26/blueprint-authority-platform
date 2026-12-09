"use client";

import { type FormEvent, useState } from "react";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { DISCIPLINE_TEXT } from "@/lib/site/itp";
import {
  ACTION_TEXT,
  BAND_TEXT,
  band,
  CATEGORY_TEXT,
  heatMap,
  RESPONSE_TEXT,
  type Risk,
  type RiskInput,
  type RiskRegister,
  type RisksCopy,
  riskNumber,
  risksCopy,
  SCALE_TEXT,
  STATUS_TEXT,
} from "@/lib/site/risks";

const DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];

const BAND_CLASS = {
  low: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
  medium: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  high: "bg-orange-200 text-orange-950 dark:bg-orange-900 dark:text-orange-50",
  extreme: "bg-red-300 text-red-950 dark:bg-red-900 dark:text-red-50",
} as const;

function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

function errorText(status: number, code: string | undefined, copy: RisksCopy) {
  if (code === "VERSION_CONFLICT") return copy.conflict;
  if (code === "VALIDATION_FAILED" || status === 422) return copy.invalid;
  if (code === "FORBIDDEN" || status === 403) return copy.forbidden;
  return copy.failed;
}

const blank: RiskInput = {
  title: "",
  description: null,
  category: "site-conditions",
  discipline: null,
  likelihood: 3,
  impact: 3,
  ownerAccountId: null,
  response: "reduce",
  actions: null,
  reviewDate: null,
  status: "open",
};

function inputOf(risk: Risk): RiskInput {
  const {
    title,
    description,
    category,
    discipline,
    likelihood,
    impact,
    ownerAccountId,
    response,
    actions,
    reviewDate,
    status,
  } = risk;
  return {
    title,
    description,
    category,
    discipline,
    likelihood,
    impact,
    ownerAccountId,
    response,
    actions,
    reviewDate,
    status,
  };
}

const field = "h-9 rounded-md border bg-background px-3 text-sm";

function RiskForm({
  locale,
  register,
  initial,
  canClose,
  busy,
  onSave,
  onCancel,
}: {
  locale: DashboardLocale;
  register: RiskRegister;
  initial: RiskInput;
  canClose: boolean;
  busy: boolean;
  onSave: (input: RiskInput) => void;
  onCancel: () => void;
}) {
  const copy = risksCopy[locale];
  const [draft, setDraft] = useState<RiskInput>(initial);
  const set = (patch: Partial<RiskInput>) => setDraft((current) => ({ ...current, ...patch }));
  const statuses = (["open", "watching", "closed"] as const).filter(
    (status) => canClose || (status !== "closed" && initial.status !== "closed") || status === initial.status,
  );
  const score = draft.likelihood * draft.impact;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({
      ...draft,
      title: draft.title.trim(),
      description: draft.description?.trim() || null,
      actions: draft.actions?.trim() || null,
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-md border p-4 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        {copy.title}
        <input
          className={field}
          required
          maxLength={200}
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        {copy.description}
        <textarea
          className="bg-background min-h-20 rounded-md border px-3 py-2 text-sm"
          maxLength={4000}
          value={draft.description ?? ""}
          onChange={(e) => set({ description: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.category}
        <select className={field} value={draft.category} onChange={(e) => set({ category: e.target.value })}>
          {Object.entries(CATEGORY_TEXT).map(([value, label]) => (
            <option key={value} value={value}>
              {label[locale]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.discipline}
        <select
          className={field}
          value={draft.discipline ?? ""}
          onChange={(e) => set({ discipline: e.target.value || null })}
        >
          <option value="">{copy.noDiscipline}</option>
          {DISCIPLINES.map((value) => (
            <option key={value} value={value}>
              {DISCIPLINE_TEXT[value]?.[locale] ?? value}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.likelihood}
        <select
          className={field}
          value={draft.likelihood}
          onChange={(e) => set({ likelihood: Number(e.target.value) })}
        >
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {SCALE_TEXT[value][locale]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.impact}
        <select className={field} value={draft.impact} onChange={(e) => set({ impact: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {SCALE_TEXT[value][locale]}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm md:col-span-2">
        {copy.score}:{" "}
        <span className={`rounded px-2 py-0.5 font-medium ${BAND_CLASS[band(score)]}`}>
          {score} · {BAND_TEXT[band(score)][locale]}
        </span>
      </p>
      <label className="flex flex-col gap-1 text-sm">
        {copy.owner}
        <select
          className={field}
          value={draft.ownerAccountId ?? ""}
          onChange={(e) => set({ ownerAccountId: e.target.value || null })}
        >
          <option value="">{copy.noOwner}</option>
          {register.people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name} · {person.company}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.response}
        <select className={field} value={draft.response} onChange={(e) => set({ response: e.target.value })}>
          {Object.entries(RESPONSE_TEXT).map(([value, label]) => (
            <option key={value} value={value}>
              {label[locale]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        {copy.actions}
        <textarea
          className="bg-background min-h-16 rounded-md border px-3 py-2 text-sm"
          maxLength={4000}
          value={draft.actions ?? ""}
          onChange={(e) => set({ actions: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.reviewDate}
        <input
          type="date"
          className={field}
          value={draft.reviewDate ?? ""}
          onChange={(e) => set({ reviewDate: e.target.value || null })}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {copy.status}
        <select
          className={field}
          value={draft.status}
          onChange={(e) => set({ status: e.target.value as RiskInput["status"] })}
        >
          {statuses.map((status) => (
            <option key={status} value={status}>
              {STATUS_TEXT[status][locale]}
            </option>
          ))}
        </select>
      </label>
      {canClose || initial === blank ? null : (
        <p className="text-muted-foreground text-xs md:col-span-2">{copy.closedOnly}</p>
      )}
      <div className="flex gap-2 md:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

export function RisksWorkspace({
  locale,
  contractId,
  printHref,
  initial,
}: {
  locale: DashboardLocale;
  contractId: string;
  printHref: string;
  initial: RiskRegister;
}) {
  const copy = risksCopy[locale];
  const [register, setRegister] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const grid = heatMap(register.risks);
  const shown = register.risks.filter((risk) => showClosed || risk.status !== "closed");

  async function save(url: string, method: "POST" | "PUT", body: Record<string, unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as { code?: string; data?: RiskRegister } | null;
      if (response.ok && payload?.data) {
        setRegister(payload.data);
        setEditing(null);
      } else setMessage(errorText(response.status, payload?.code, copy));
    } catch {
      setMessage(copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{copy.pageTitle}</CardTitle>
          <CardDescription>{copy.intro}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {register.canRaise ? (
              <Button type="button" onClick={() => setEditing("new")} disabled={editing === "new"}>
                {copy.raise}
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={printHref}>{copy.print}</Link>
            </Button>
          </div>
          {message ? <p className="text-destructive text-sm">{message}</p> : null}
          {editing === "new" ? (
            <RiskForm
              locale={locale}
              register={register}
              initial={blank}
              canClose={false}
              busy={busy}
              onSave={(input) => save(`/api/contracts/${contractId}/site-risks`, "POST", input)}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{copy.heatMap}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-1 text-sm">
              <thead>
                <tr>
                  <th className="text-muted-foreground px-2 text-start text-xs font-normal">
                    {copy.likelihood} ↓ / {copy.impact} →
                  </th>
                  {[1, 2, 3, 4, 5].map((impact) => (
                    <th key={impact} className="w-14 font-medium">
                      {impact}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map((row, index) => {
                  const likelihood = 5 - index;
                  return (
                    <tr key={likelihood}>
                      <th className="px-2 text-start text-xs font-normal">{SCALE_TEXT[likelihood][locale]}</th>
                      {row.map((count, column) => (
                        <td
                          key={`${likelihood}-${column + 1}`}
                          className={`h-11 w-14 rounded text-center font-semibold tabular-nums ${BAND_CLASS[band(likelihood * (column + 1))]}`}
                        >
                          {count || ""}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">
            {copy.pageTitle} ({shown.length})
          </CardTitle>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
            {copy.showClosed}
          </label>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {shown.length === 0 ? <p className="text-muted-foreground text-sm">{copy.none}</p> : null}
          {shown.map((risk) => (
            <div key={risk.id} className="flex flex-col gap-2 rounded-md border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <p className="font-medium">
                    <span className="text-muted-foreground">{riskNumber(risk.number)}</span> · {risk.title}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {CATEGORY_TEXT[risk.category]?.[locale] ?? risk.category}
                    {risk.discipline ? ` · ${DISCIPLINE_TEXT[risk.discipline]?.[locale] ?? risk.discipline}` : ""} ·{" "}
                    {copy.owner}: {risk.ownerName ?? copy.noOwner} · {copy.raisedBy}: {risk.raisedBy.name} (
                    {risk.raisedBy.company})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${BAND_CLASS[risk.band]}`}>
                    {risk.likelihood}×{risk.impact} = {risk.score} · {BAND_TEXT[risk.band][locale]}
                  </span>
                  <Badge variant={risk.status === "closed" ? "secondary" : "outline"}>
                    {STATUS_TEXT[risk.status][locale]}
                  </Badge>
                  {risk.reviewDue ? <Badge variant="destructive">{copy.reviewDue}</Badge> : null}
                  {risk.canEdit && editing !== risk.id ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(risk.id)}>
                      {copy.edit}
                    </Button>
                  ) : null}
                </div>
              </div>
              {risk.description ? <p className="text-sm whitespace-pre-line">{risk.description}</p> : null}
              <p className="text-sm">
                <span className="text-muted-foreground">{copy.response}:</span>{" "}
                {RESPONSE_TEXT[risk.response]?.[locale] ?? risk.response}
                {risk.actions ? ` — ${risk.actions}` : ""}
                {risk.reviewDate ? (
                  <>
                    {" "}
                    · <span className="text-muted-foreground">{copy.reviewDate}:</span>{" "}
                    <bdi dir="ltr">{risk.reviewDate}</bdi>
                  </>
                ) : null}
              </p>
              <details className="text-xs">
                <summary className="text-muted-foreground cursor-pointer">
                  {copy.history} ({risk.history.length})
                </summary>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {risk.history
                    .slice()
                    .reverse()
                    .map((event) => (
                      <li key={`${event.at}-${event.action}`}>
                        <bdi dir="ltr">{event.at.slice(0, 16).replace("T", " ")}</bdi> ·{" "}
                        {ACTION_TEXT[event.action][locale]} · {event.by}
                      </li>
                    ))}
                </ul>
              </details>
              {editing === risk.id ? (
                <RiskForm
                  locale={locale}
                  register={register}
                  initial={inputOf(risk)}
                  canClose={register.canClose}
                  busy={busy}
                  onSave={(input) =>
                    save(`/api/contracts/${contractId}/site-risks/${risk.id}`, "PUT", {
                      ...input,
                      recordVersion: risk.recordVersion,
                    })
                  }
                  onCancel={() => setEditing(null)}
                />
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

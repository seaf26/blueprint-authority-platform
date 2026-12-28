"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BlockerHelp } from "@/components/blocker-help";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { type BoqLineInput, parseBoqCsv, toMinorUnits } from "@/lib/boq-csv.mjs";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { contractSigningBlockers, executionBlockerCopy } from "@/lib/i18n/execution-blocker-copy";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { formatDate, postJson } from "@/lib/onboarding-client";
import type { PaymentRules } from "@/lib/certificate-money.mjs";

import { FileDropInput } from "@/components/file-drop-input";

import { PaymentRulesCard } from "./payment-rules-card";

type Line = {
  item_code: string;
  description: string;
  discipline: string;
  unit: string | null;
  quantity: string;
  unit_rate_minor: number | null;
  line_amount_minor: number | null;
  location: string | null;
};
export type DraftData = {
  contract_id: string;
  project_id: string;
  state: "Draft" | "Active";
  awarded_company_label: string;
  currency: string | null;
  retention_basis_points: number;
  payment_period_days: number | null;
  completion_date: string | null;
  payment_rules: PaymentRules | null;
  items: Line[];
  totals: { contract_value_minor: number; retention_minor: number; line_count: number };
  content_digest: string;
  signing_blockers: string[];
  signatures: Array<{ role: string; account_id: string; matches_current_content: boolean; confirmed_at: string }>;
  viewer: { account_id: string; role: string; can_edit: boolean; can_edit_terms: boolean; can_configure_sla: boolean; sla_configured: boolean };
};

type Row = { item_code: string; description: string; discipline: string; unit: string; quantity: string; rate: string; location: string };

const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"] as const;
const fieldClass = "min-h-9 w-full rounded-md border bg-background px-2 py-1.5 text-sm";

export function money(minor: number, currency: string | null, locale: DashboardLocale): string {
  return `${(minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency ?? ""}`.trim();
}

function toRow(line: Line): Row {
  return {
    item_code: line.item_code,
    description: line.description,
    discipline: line.discipline,
    unit: line.unit ?? "",
    quantity: line.quantity,
    rate: line.unit_rate_minor === null ? "" : (line.unit_rate_minor / 100).toFixed(2),
    location: line.location ?? "",
  };
}

const emptyRow = (): Row => ({ item_code: "", description: "", discipline: "architectural", unit: "", quantity: "", rate: "", location: "" });

export function ContractDraftWorkspace({ locale, copy, projectId, data }: { locale: DashboardLocale; copy: OnboardingCopy; projectId: string; data: DraftData }) {
  const text = copy.contractDraft;
  const router = useRouter();
  const base = `/api/contracts/${data.contract_id}`;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [rows, setRows] = useState<Row[]>(() => (data.items.length > 0 ? data.items.map(toRow) : [emptyRow()]));
  const [csv, setCsv] = useState("");
  // Owner rule 17 Dec 2026: pressing Sign while something is missing tells the people who can fix it.
  const [signRefused, setSignRefused] = useState(false);
  const blockerCopy = executionBlockerCopy[locale];
  const signBlockerIntro = signRefused ? blockerCopy.signRefusedIntro : blockerCopy.signIntro;
  const signed = new Set(data.signatures.filter((signature) => signature.matches_current_content).map((signature) => signature.role));
  const youSigned = data.signatures.some((signature) => signature.account_id === data.viewer.account_id && signature.matches_current_content);
  const canSign = data.state === "Draft" && (data.viewer.role === "owner-ceo" || data.viewer.role === "contractor-director") && !youSigned;
  const roleNames = text.signing.roles;

  function failure(result: Exclude<Awaited<ReturnType<typeof postJson>>, { ok: true }>, invalid: string): string {
    if (result === "csrf-missing") return copy.common.csrfMissing;
    if (result.httpStatus === 401) return copy.common.sessionExpired;
    if (result.httpStatus === 403) return copy.common.denied;
    if (result.code === "CONTENT_CHANGED") return text.signing.changed;
    if (result.code === "SLA_CONFIGURED") return text.boq.locked;
    if (result.code === "PAYMENT_RULES_EXCEED_WORK") return text.paymentRules.errors.exceed;
    if (result.httpStatus === 422) return invalid;
    return copy.common.failed;
  }

  async function send(method: "PUT" | "POST", path: string, body: Record<string, unknown>, success: string, invalid: string) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = method === "PUT" ? await putJson(path, body) : await postJson(path, body);
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ ok: true, text: success });
      router.refresh();
    } else setMessage({ ok: false, text: failure(result as never, invalid) });
  }

  async function sign() {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await postJson(`${base}/signatures`, { content_digest: data.content_digest });
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setSignRefused(false);
      setMessage({ ok: true, text: text.signing.signed });
      router.refresh();
    } else if (typeof result !== "string" && result.code === "SIGNING_BLOCKED") {
      // The refusal does not carry the list; the refreshed draft does, and the blocker box below shows it.
      setSignRefused(true);
      router.refresh();
    } else setMessage({ ok: false, text: failure(result as never, text.signing.changed) });
  }

  function saveTerms(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const percent = Number(String(form.get("retention")));
    const basisPoints = Math.round(percent * 100);
    const days = Number(String(form.get("payment")));
    const completion = String(form.get("completion") ?? "");
    if (!Number.isFinite(percent) || basisPoints < 0 || basisPoints > 2000 || !Number.isInteger(days) || days < 0 || days > 365 || !/^\d{4}-\d{2}-\d{2}$/.test(completion)) {
      return setMessage({ ok: false, text: text.terms.invalid });
    }
    void send("PUT", `${base}/draft/commercial-terms`, { retention_basis_points: basisPoints, payment_period_days: days, completion_date: completion }, text.terms.saved, text.terms.invalid);
  }

  async function savePaymentRules(rules: PaymentRules): Promise<{ ok: boolean; text: string }> {
    if (pending) return { ok: false, text: copy.common.failed };
    setPending(true);
    setMessage(null);
    const result = await putJson(`${base}/draft/payment-rules`, rules);
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      router.refresh();
      return { ok: true, text: text.paymentRules.saved };
    }
    return { ok: false, text: failure(result as never, text.paymentRules.invalid) };
  }

  function saveBoq() {
    const items: BoqLineInput[] = [];
    for (const row of rows) {
      const rate = toMinorUnits(row.rate);
      if (rate === null || !/^\d{1,21}(\.\d{1,9})?$/.test(row.quantity) || !/[1-9]/.test(row.quantity) || row.item_code.trim() === "" || row.description.trim() === "") {
        return setMessage({ ok: false, text: text.boq.invalid });
      }
      items.push({
        item_code: row.item_code.trim(),
        description: row.description.trim(),
        discipline: row.discipline,
        unit: row.unit.trim() === "" ? null : row.unit.trim(),
        quantity: row.quantity.trim(),
        unit_rate_minor: rate,
        location: row.location.trim() === "" ? null : row.location.trim(),
      });
    }
    void send("PUT", `${base}/draft/boq`, { items }, text.boq.saved, text.boq.invalid);
  }

  function importCsv() {
    const parsed = parseBoqCsv(csv);
    if (!parsed.ok) {
      const reason = text.boq.importReasons[parsed.reason as keyof typeof text.boq.importReasons] ?? parsed.reason;
      return setMessage({ ok: false, text: interpolate(text.boq.importFailed, { line: parsed.line, reason }) });
    }
    setRows(
      parsed.items.map((item) => ({
        item_code: item.item_code,
        description: item.description,
        discipline: item.discipline,
        unit: item.unit ?? "",
        quantity: item.quantity,
        rate: (item.unit_rate_minor / 100).toFixed(2),
        location: item.location ?? "",
      })),
    );
    setMessage(null);
  }

  async function readCsvFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file && file.size <= 2 * 1024 * 1024) setCsv(await file.text());
  }

  function update(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  }

  return (
    <div className="grid gap-6">
      {message ? (
        <p className="rounded-md border px-3 py-2 text-sm" role={message.ok ? "status" : "alert"} aria-live="polite">
          {message.text}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{data.awarded_company_label}</CardTitle>
          <CardDescription>{text.state[data.state]}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
          <div>
            <p className="text-muted-foreground">{text.totals.value}</p>
            <p className="font-medium">{money(data.totals.contract_value_minor, data.currency, locale)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">{text.totals.retention}</p>
            <p className="font-medium">{money(data.totals.retention_minor, data.currency, locale)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">{text.totals.lines}</p>
            <p className="font-medium">{data.totals.line_count}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{text.terms.title}</CardTitle>
          <CardDescription>
            {text.terms.currency}: {data.currency ?? copy.common.none}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveTerms} className="grid gap-4 sm:grid-cols-4">
            <fieldset disabled={pending || !data.viewer.can_edit_terms} className="contents">
              <label className="grid gap-1.5 text-sm">
                {text.terms.retention}
                <input name="retention" defaultValue={(data.retention_basis_points / 100).toString()} inputMode="decimal" dir="ltr" className={fieldClass} required />
              </label>
              <label className="grid gap-1.5 text-sm">
                {text.terms.payment}
                <input name="payment" defaultValue={data.payment_period_days ?? ""} inputMode="numeric" dir="ltr" className={fieldClass} required />
              </label>
              <label className="grid gap-1.5 text-sm">
                {text.terms.completion}
                <input name="completion" type="date" defaultValue={data.completion_date ?? ""} dir="ltr" className={fieldClass} required />
              </label>
              {data.viewer.can_edit_terms ? (
                <div className="self-end">
                  <Button type="submit" disabled={pending}>
                    {text.terms.save}
                  </Button>
                </div>
              ) : null}
            </fieldset>
          </form>
        </CardContent>
      </Card>

      <PaymentRulesCard
        locale={locale}
        copy={text.paymentRules}
        rules={data.payment_rules}
        retentionBasisPoints={data.retention_basis_points}
        contractValueMinor={data.totals.contract_value_minor}
        currency={data.currency}
        signed={data.state === "Active"}
        canEdit={data.viewer.can_edit_terms}
        pending={pending}
        saving={copy.common.saving}
        onSave={savePaymentRules}
        inForceHref={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(data.contract_id)}/payments/rules`}
      />

      <Card>
        <CardHeader>
          <CardTitle>{text.boq.title}</CardTitle>
          <CardDescription>{data.viewer.can_edit ? text.boq.help : data.viewer.sla_configured ? text.boq.locked : ""}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {data.viewer.can_edit ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] text-sm">
                  <thead>
                    <tr className="border-b">
                      {[text.boq.code, text.boq.description, text.boq.discipline, text.boq.unit, text.boq.quantity, text.boq.rate, text.boq.location].map((label) => (
                        <th key={label} className="px-1 py-2 text-start font-medium">
                          {label}
                        </th>
                      ))}
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional until saved
                      <tr key={index} className="align-top">
                        <td className="px-1 py-1"><input value={row.item_code} onChange={(event) => update(index, { item_code: event.target.value })} dir="ltr" className={fieldClass} /></td>
                        <td className="px-1 py-1"><input value={row.description} onChange={(event) => update(index, { description: event.target.value })} className={fieldClass} /></td>
                        <td className="px-1 py-1">
                          <select value={row.discipline} onChange={(event) => update(index, { discipline: event.target.value })} className={fieldClass}>
                            {DISCIPLINES.map((discipline) => (
                              <option key={discipline} value={discipline}>
                                {text.boq.disciplines[discipline]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1 py-1"><input value={row.unit} onChange={(event) => update(index, { unit: event.target.value })} dir="ltr" className={fieldClass} /></td>
                        <td className="px-1 py-1"><input value={row.quantity} onChange={(event) => update(index, { quantity: event.target.value })} inputMode="decimal" dir="ltr" className={fieldClass} /></td>
                        <td className="px-1 py-1"><input value={row.rate} onChange={(event) => update(index, { rate: event.target.value })} inputMode="decimal" dir="ltr" className={fieldClass} /></td>
                        <td className="px-1 py-1"><input value={row.location} onChange={(event) => update(index, { location: event.target.value })} className={fieldClass} /></td>
                        <td className="px-1 py-1">
                          <Button type="button" variant="outline" size="sm" onClick={() => setRows((current) => (current.length > 1 ? current.filter((_, position) => position !== index) : current))}>
                            {text.boq.remove}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, emptyRow()])}>
                  {text.boq.add}
                </Button>
                <Button type="button" disabled={pending} onClick={saveBoq}>
                  {pending ? copy.common.saving : text.boq.save}
                </Button>
              </div>
              {/* UX plan step 4 (owner request 11 Dec 2026): CSV import shows at once, not behind a fold. */}
              <section className="rounded-md border p-4">
                <h3 className="font-medium text-sm">{text.boq.importTitle}</h3>
                <div className="mt-3 grid gap-3">
                  <p className="text-muted-foreground text-xs">{text.boq.importHelp}</p>
                  <FileDropInput type="file" accept=".csv,text/csv" onChange={readCsvFile} aria-label={text.boq.importFile} />
                  <textarea value={csv} onChange={(event) => setCsv(event.target.value)} dir="ltr" className="min-h-28 w-full rounded-md border bg-background px-3 py-2 font-mono text-xs" />
                  <div>
                    <Button type="button" variant="outline" onClick={importCsv}>
                      {text.boq.importButton}
                    </Button>
                  </div>
                </div>
              </section>
            </>
          ) : (
            <div className="overflow-x-auto">
              {data.items.length === 0 ? (
                <p className="text-muted-foreground text-sm">{text.boq.empty}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      {[text.boq.code, text.boq.description, text.boq.unit, text.boq.quantity, text.boq.rate, text.boq.amount].map((label) => (
                        <th key={label} className="py-2 pe-4 text-start font-medium">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((line) => (
                      <tr key={line.item_code} className="border-b align-top">
                        <td className="py-2 pe-4" dir="ltr">{line.item_code}</td>
                        <td className="py-2 pe-4">{oneLanguage(line.description, locale)}</td>
                        <td className="py-2 pe-4" dir="ltr">{line.unit ?? copy.common.none}</td>
                        <td className="py-2 pe-4" dir="ltr">{line.quantity}</td>
                        <td className="py-2 pe-4">{line.unit_rate_minor === null ? copy.common.none : money(line.unit_rate_minor, data.currency, locale)}</td>
                        <td className="py-2 pe-4">{line.line_amount_minor === null ? copy.common.none : money(line.line_amount_minor, data.currency, locale)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {data.state === "Draft" && data.viewer.can_configure_sla ? (
        <Card>
          <CardHeader>
            <CardTitle>{text.sla.title}</CardTitle>
            <CardDescription>{text.sla.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(data.contract_id)}/site-inspection-sla`}>{text.sla.open}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : data.viewer.sla_configured && data.state === "Draft" ? (
        <p className="text-muted-foreground text-sm">{text.sla.done}</p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{text.signing.title}</CardTitle>
          <CardDescription>{text.signing.description}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          <p>
            <span className="text-muted-foreground">{text.signing.digest}: </span>
            <code dir="ltr" className="text-xs">{data.content_digest.slice(0, 16)}…</code>
          </p>
          {data.signing_blockers.length > 0 && data.state === "Draft" ? (
            <BlockerHelp
              projectId={projectId}
              blockers={contractSigningBlockers(locale, data.signing_blockers, projectId, data.contract_id, text.signing.blockers)}
              notify={signRefused}
              title={blockerCopy.signTitle}
              intro={signBlockerIntro}
            />
          ) : null}
          {data.signatures.length === 0 ? (
            <p className="text-muted-foreground">{text.signing.none}</p>
          ) : (
            <ul className="grid gap-1">
              {data.signatures.map((signature) => (
                <li key={signature.role}>
                  {roleNames[signature.role as keyof typeof roleNames] ?? signature.role} — {formatDate(signature.confirmed_at, locale)}
                  {signature.matches_current_content ? "" : ` (${text.signing.stale})`}
                </li>
              ))}
            </ul>
          )}
          {data.state === "Active" ? (
            <p role="status">{text.signing.activated}</p>
          ) : (
            <p className="text-muted-foreground">
              {interpolate(text.signing.waiting, {
                roles: [...signed].map((role) => roleNames[role as keyof typeof roleNames] ?? role).join(", ") || copy.common.none,
                missing: (["owner-ceo", "contractor-director"] as const).filter((role) => !signed.has(role)).map((role) => roleNames[role]).join(", "),
              })}
            </p>
          )}
          {youSigned ? <p role="status">{text.signing.youSigned}</p> : null}
          {canSign ? (
            <div>
              {/* Left pressable while blocked: the server refuses and tells whoever can fix it (owner rule 17 Dec 2026). */}
              <Button type="button" disabled={pending} onClick={() => void sign()}>
                {pending ? text.signing.signing : text.signing.sign}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

async function putJson(path: string, body: Record<string, unknown>) {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return "csrf-missing" as const;
  try {
    const response = await fetch(path, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(entry.slice("blueprint-csrf=".length)) },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => ({}))) as { data?: unknown; code?: string; status?: string };
    if (response.ok) return { ok: true as const, data: result.data ?? null };
    return { ok: false as const, httpStatus: response.status, code: result.code ?? result.status ?? "REQUEST_FAILED" };
  } catch {
    return { ok: false as const, httpStatus: 0, code: "NETWORK" };
  }
}

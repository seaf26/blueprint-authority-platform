"use client";

import { useState } from "react";

import Link from "next/link";

import type { ContractLetterhead } from "@/components/print/letterhead";
import { SiteFormFields } from "@/components/site-forms/form-fields";
import { SiteFormPaper } from "@/components/site-forms/form-paper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { siteFormCall } from "@/lib/site/forms/client";
import {
  type FieldDef,
  type FormDefinition,
  type FormValues,
  formHref,
  label,
  type Section,
  type SiteForm,
  siteFormsCopy,
  stateLabel,
  storedValues,
  type WorkItemOption,
  withDefaults,
} from "@/lib/site/forms/site-forms";

const BASE = "/dashboard/site/forms";

function missingLabels(fields: FieldDef[], values: FormValues, locale: DashboardLocale): string[] {
  return fields
    .filter((field) => {
      if (!field.required) return false;
      const value = values[field.key];
      return value === null || value === undefined || (Array.isArray(value) && value.length === 0);
    })
    .map((field) => label(field.label, locale));
}

/**
 * One site form. The person who started a draft fills its first part and submits it; the other side answers; for some
 * forms the opening side closes it. Below, the sheet as it will print.
 */
const OPEN_VARIATION = { en: "Open a variation order proposal", ar: "فتح مقترح أمر تغيير" } as const;

/** A change request the consultant answered "proceed" (spec 344) can open a pre-filled variation order proposal. */
function proceedToVariation(form: SiteForm): boolean {
  const decision = (form.reply as Record<string, unknown> | null)?.decision;
  return Array.isArray(decision) ? decision.includes("proceed") : decision === "proceed";
}

export function SiteFormEditor({
  locale,
  projectId,
  definition,
  initialForm,
  letterhead,
  timeZone,
  workItems,
}: {
  locale: DashboardLocale;
  projectId: string;
  definition: FormDefinition;
  initialForm: SiteForm;
  letterhead: ContractLetterhead | null;
  timeZone: string;
  workItems: WorkItemOption[];
}) {
  const copy = siteFormsCopy[locale];
  const [form, setForm] = useState(initialForm);
  const [content, setContent] = useState<FormValues>(() =>
    withDefaults(definition.sections.content, initialForm.content),
  );
  const [reply, setReply] = useState<FormValues>(() => withDefaults(definition.sections.reply, initialForm.reply));
  const [close, setClose] = useState<FormValues>(() => withDefaults(definition.sections.close, initialForm.close));
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const base = `/api/contracts/${form.contractId}/site-forms/${form.id}`;

  function fail(code: string) {
    const texts: Record<string, string> = {
      VERSION_CONFLICT: copy.conflict,
      FORBIDDEN: copy.forbidden,
      VALIDATION_FAILED: copy.invalid,
    };
    const text = texts[code] ?? copy.failed;
    setMessage({ tone: "error", text });
  }

  async function run(action: string, call: () => Promise<{ ok: true; form: SiteForm } | { ok: false; code: string }>) {
    setBusy(action);
    setMessage(null);
    const result = await call();
    setBusy(null);
    if (!result.ok) {
      fail(result.code);
      return null;
    }
    setForm(result.form);
    return result.form;
  }

  async function saveDraft(): Promise<SiteForm | null> {
    return run("save", () =>
      siteFormCall("PUT", base, {
        recordVersion: form.recordVersion,
        content: storedValues(definition.sections.content, content),
      }),
    );
  }

  async function submit() {
    const missing = missingLabels(definition.sections.content, content, locale);
    if (missing.length > 0) {
      setMessage({ tone: "error", text: `${copy.missing} ${missing.join("، ")}` });
      return;
    }
    const saved = await saveDraft();
    if (!saved) return;
    await run("submit", () => siteFormCall("POST", `${base}/submit`, { recordVersion: saved.recordVersion }));
  }

  async function answer(section: Exclude<Section, "content">) {
    const values = section === "reply" ? reply : close;
    const missing = missingLabels(definition.sections[section], values, locale);
    if (missing.length > 0) {
      setMessage({ tone: "error", text: `${copy.missing} ${missing.join("، ")}` });
      return;
    }
    await run(section, () =>
      siteFormCall("POST", `${base}/${section}`, {
        recordVersion: form.recordVersion,
        [section]: storedValues(definition.sections[section], values),
      }),
    );
  }

  const number = form.formNumber === null ? null : `${definition.code}-${String(form.formNumber).padStart(3, "0")}`;
  const preview: SiteForm = form.can.edit ? { ...form, content } : form;

  return (
    <div className="flex flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>
            {label(definition.title, locale)}
            {number ? (
              <span className="text-muted-foreground ms-2 text-base font-normal" dir="ltr">
                {number}
              </span>
            ) : null}
          </CardTitle>
          <CardDescription>
            {stateLabel(definition, form.state, copy)} · {form.createdBy.name} ({form.createdBy.company})
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`${BASE}?${new URLSearchParams({ projectId, contractId: form.contractId }).toString()}`}>
              {copy.backToForms}
            </Link>
          </Button>
          {form.state !== "draft" ? (
            <Button asChild variant="outline" size="sm">
              <Link href={formHref(BASE, form.id, projectId, form.contractId, true)}>{copy.print}</Link>
            </Button>
          ) : null}
          {form.formType === "scope-change-request" && proceedToVariation(form) ? (
            <Button asChild size="sm">
              <Link
                href={`/dashboard/projects/${projectId}/contracts/${form.contractId}/payments?fromChange=${form.id}#variation-order-new`}
              >
                {OPEN_VARIATION[locale]}
              </Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-destructive text-sm" : "text-sm"}
        >
          {message.text}
        </p>
      ) : null}

      {form.can.edit ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.sections.content}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <SiteFormFields
              workItems={workItems}
              idPrefix="content"
              fields={definition.sections.content}
              values={content}
              locale={locale}
              disabled={busy !== null}
              onChange={(update) => setContent((current) => update(current))}
            />
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                onClick={async () => {
                  if (await saveDraft()) setMessage({ tone: "ok", text: copy.saved });
                }}
              >
                {busy === "save" ? copy.saving : copy.save}
              </Button>
              <Button type="button" disabled={busy !== null} onClick={submit}>
                {busy === "submit" ? copy.submitting : copy.submit}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {form.can.reply ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.sections.reply}</CardTitle>
            <CardDescription>{copy.yourTurnReply}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <SiteFormFields
              workItems={workItems}
              idPrefix="reply"
              fields={definition.sections.reply}
              values={reply}
              locale={locale}
              disabled={busy !== null}
              onChange={(update) => setReply((current) => update(current))}
            />
            <div>
              <Button type="button" disabled={busy !== null} onClick={() => answer("reply")}>
                {busy === "reply" ? copy.sending : copy.sendReply}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {form.can.close ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.sections.close}</CardTitle>
            <CardDescription>{copy.yourTurnClose}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <SiteFormFields
              workItems={workItems}
              idPrefix="close"
              fields={definition.sections.close}
              values={close}
              locale={locale}
              disabled={busy !== null}
              onChange={(update) => setClose((current) => update(current))}
            />
            <div>
              <Button type="button" disabled={busy !== null} onClick={() => answer("close")}>
                {busy === "close" ? copy.sending : copy.closeForm}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="form-paper-preview">
        <SiteFormPaper
          definition={definition}
          form={preview}
          letterhead={letterhead}
          locale={locale}
          timeZone={timeZone}
        />
      </div>
    </div>
  );
}

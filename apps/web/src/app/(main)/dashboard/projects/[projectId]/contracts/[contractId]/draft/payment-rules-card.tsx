"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RequiredMark } from "@/components/ui/required-mark";
import { certificateToDate, type PaymentRules, shareMinor } from "@/lib/certificate-money.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { formFromRules, type PaymentRulesForm, rulesFromForm } from "@/lib/payment-rules-form.mjs";

type Copy = OnboardingCopy["contractDraft"]["paymentRules"];
type Props = {
  locale: DashboardLocale;
  copy: Copy;
  rules: PaymentRules | null;
  retentionBasisPoints: number;
  contractValueMinor: number;
  currency: string | null;
  signed: boolean;
  canEdit: boolean;
  pending: boolean;
  saving: string;
  onSave: (rules: PaymentRules) => Promise<{ ok: boolean; text: string }>;
};

const fieldClass = "min-h-9 w-full rounded-md border bg-background px-2 py-1.5 text-sm";

function percent(basisPoints: number, locale: DashboardLocale): string {
  const value = basisPoints / 10000;
  return value.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { style: "percent", maximumFractionDigits: 2 });
}

/** Spec 363: the money rules both parties sign. Nothing is filled in, and no tax rate is ever suggested. */
export function PaymentRulesCard(props: Props) {
  const { copy, canEdit, rules, signed } = props;
  return (
    <Card id="payment-rules">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{canEdit ? copy.help : copy.readHelp}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {canEdit ? (
          <RulesForm {...props} />
        ) : rules ? (
          <>
            <RulesList {...props} rules={rules} />
            <Example {...props} rules={rules} />
          </>
        ) : (
          <p className="text-muted-foreground text-sm">{signed ? copy.signedWithout : copy.notSet}</p>
        )}
      </CardContent>
    </Card>
  );
}

function RulesForm(props: Props) {
  const { copy, rules, retentionBasisPoints, pending, saving, onSave } = props;
  const [form, setForm] = useState<PaymentRulesForm>(() => formFromRules(rules));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const answer = rulesFromForm(form, retentionBasisPoints);
  // Any typed zero ("0", "0.00", "٠") means there is no advance, so there is nothing to recover.
  const noAdvance = /^[0٠]+([.٫][0٠]+)?$/.test(form.advance.trim());

  function set(patch: Partial<PaymentRulesForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setMessage(null);
  }
  function setLine(index: number, patch: Partial<PaymentRulesForm["deductions"][number]>) {
    set({ deductions: form.deductions.map((line, position) => (position === index ? { ...line, ...patch } : line)) });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answer.ok) return setMessage({ ok: false, text: copy.errors[answer.reason] });
    setMessage(await onSave(answer.rules));
  }

  const percentField = (
    key: "advance" | "recovery" | "limit" | "release" | "vatRate",
    label: string,
    required = true,
  ) => (
    <label className="grid content-start gap-1.5 text-sm">
      <span>
        {label}
        {required ? <RequiredMark /> : null}
      </span>
      <input
        value={form[key]}
        onChange={(event) => set({ [key]: event.target.value })}
        inputMode="decimal"
        dir="ltr"
        aria-required={required}
        className={fieldClass}
      />
    </label>
  );
  const choice = <Key extends "hasVat" | "afterRecovery" | "afterRetention">(
    key: Key,
    question: string,
    options: ReadonlyArray<readonly [PaymentRulesForm[Key], string]>,
  ) => (
    <fieldset className="grid content-start gap-2 text-sm">
      <legend className="mb-1.5">
        {question}
        <RequiredMark />
      </legend>
      {options.map(([value, label]) => (
        <label key={value} className="flex min-h-6 items-center gap-2">
          <input
            type="radio"
            name={`payment-rules-${key}`}
            checked={form[key] === value}
            onChange={() => set({ [key]: value })}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );

  return (
    <form onSubmit={save} className="grid gap-6" noValidate>
      <fieldset disabled={pending} className="grid gap-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>label]:content-between">
          {percentField("advance", copy.advance)}
          {noAdvance ? null : percentField("recovery", copy.recovery)}
          {percentField("limit", copy.limit, false)}
          {percentField("release", copy.release)}
        </div>
        <p className="text-muted-foreground text-xs">{copy.retentionNote}</p>

        <section className="grid gap-4 border-t pt-4">
          <div>
            <h3 className="font-medium text-sm">{copy.vatTitle}</h3>
            <p className="text-muted-foreground text-xs">{copy.taxNote}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {choice("hasVat", copy.vatQuestion, [
              ["no", copy.vatNo],
              ["yes", copy.vatYes],
            ])}
            {form.hasVat === "yes" ? (
              <>
                {percentField("vatRate", copy.vatRate)}
                {choice("afterRecovery", copy.vatRecovery, [
                  ["before", copy.before],
                  ["after", copy.after],
                ])}
                {choice("afterRetention", copy.vatRetention, [
                  ["before", copy.before],
                  ["after", copy.after],
                ])}
              </>
            ) : null}
          </div>
        </section>

        <section className="grid gap-4 border-t pt-4">
          <h3 className="font-medium text-sm">{copy.deductionsTitle}</h3>
          {form.deductions.length === 0 ? <p className="text-muted-foreground text-sm">{copy.noDeductions}</p> : null}
          {form.deductions.map((line, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional until saved
            <div key={index} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_7rem_1fr_auto]">
              <label className="grid gap-1.5 text-sm">
                {copy.nameEn}
                <input
                  value={line.nameEn}
                  onChange={(event) => setLine(index, { nameEn: event.target.value })}
                  maxLength={120}
                  dir="ltr"
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1.5 text-sm">
                {copy.nameAr}
                <input
                  value={line.nameAr}
                  onChange={(event) => setLine(index, { nameAr: event.target.value })}
                  maxLength={120}
                  dir="rtl"
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1.5 text-sm">
                {copy.rate}
                <input
                  value={line.rate}
                  onChange={(event) => setLine(index, { rate: event.target.value })}
                  inputMode="decimal"
                  dir="ltr"
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1.5 text-sm">
                {copy.base}
                <select
                  value={line.base}
                  onChange={(event) => setLine(index, { base: event.target.value as "" | "work" | "net" })}
                  className={fieldClass}
                >
                  <option value="">{copy.choose}</option>
                  <option value="work">{copy.baseWork}</option>
                  <option value="net">{copy.baseNet}</option>
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                onClick={() => set({ deductions: form.deductions.filter((_, position) => position !== index) })}
              >
                {copy.remove}
              </Button>
            </div>
          ))}
          {form.deductions.length < 10 ? (
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  set({ deductions: [...form.deductions, { nameEn: "", nameAr: "", rate: "", base: "" }] })
                }
              >
                {copy.addDeduction}
              </Button>
            </div>
          ) : null}
        </section>
      </fieldset>

      {answer.ok ? (
        <Example {...props} rules={answer.rules} />
      ) : (
        <p className="border-t pt-4 text-muted-foreground text-sm">{copy.exampleWaiting}</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? saving : copy.save}
        </Button>
        {message ? (
          <p className={message.ok ? "text-sm" : "text-destructive text-sm"} role={message.ok ? "status" : "alert"}>
            {message.text}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function RulesList({ copy, locale, rules }: Props & { rules: PaymentRules }) {
  const side = (after: boolean) => (after ? copy.after : copy.before);
  const rows: Array<[string, string]> = [
    [copy.advance, percent(rules.advance_basis_points, locale)],
    ...(rules.advance_basis_points > 0
      ? ([[copy.recovery, percent(rules.recovery_basis_points, locale)]] as Array<[string, string]>)
      : []),
    [
      copy.limitShort,
      rules.retention_limit_basis_points === null ? copy.noLimit : percent(rules.retention_limit_basis_points, locale),
    ],
    [copy.release, percent(rules.completion_release_basis_points, locale)],
    [copy.vatTitle, rules.vat ? percent(rules.vat.basis_points, locale) : copy.vatNo],
    ...(rules.vat
      ? ([
          [copy.vatRecovery, side(rules.vat.after_recovery)],
          [copy.vatRetention, side(rules.vat.after_retention)],
        ] as Array<[string, string]>)
      : []),
    ...rules.deductions.map((line): [string, string] => [
      locale === "ar" ? line.name_ar : line.name_en,
      `${percent(line.basis_points, locale)} ${line.base === "net" ? copy.ofNet : copy.ofWork}`,
    ]),
    ...(rules.deductions.length === 0 ? ([[copy.deductionsTitle, copy.noDeductions]] as Array<[string, string]>) : []),
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([label, value], index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two deductions may share a name
        <div key={index}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A first certificate for a tenth of the contract, so both sides see what the percentages do before they sign. */
function Example({
  copy,
  locale,
  rules,
  retentionBasisPoints,
  contractValueMinor,
  currency,
}: Props & { rules: PaymentRules }) {
  if (contractValueMinor <= 0)
    return <p className="border-t pt-4 text-muted-foreground text-sm">{copy.exampleNoValue}</p>;
  const advance = shareMinor(contractValueMinor, rules.advance_basis_points);
  const result = certificateToDate(
    { ...rules, retention_basis_points: retentionBasisPoints },
    {
      contractValueMinor,
      advancePaidMinor: advance,
      boqMinor: shareMinor(contractValueMinor, 1000),
      variationsMinor: 0,
    },
  );
  const amount = (minor: number) =>
    (minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const lines: Array<[string, number]> = [
    [copy.work, result.work],
    ...(rules.advance_basis_points > 0 ? ([[copy.recoveryLine, -result.recovery]] as Array<[string, number]>) : []),
    [copy.retentionLine, -result.retention],
    ...(rules.vat ? ([[copy.vatTitle, result.vat]] as Array<[string, number]>) : []),
    ...rules.deductions.map((line, index): [string, number] => [
      (locale === "ar" ? line.name_ar : line.name_en) || copy.deductionsTitle,
      -result.deductions[index],
    ]),
  ];
  // Amounts line up on their last digit, which is on the right in both languages.
  const cell = "whitespace-nowrap py-1.5 ps-4 text-right tabular-nums";
  return (
    <section className="grid gap-2 border-t pt-4">
      <h3 className="font-medium text-sm">{copy.exampleTitle}</h3>
      <p className="text-muted-foreground text-xs">{copy.exampleHelp}</p>
      <table className="w-full max-w-xl text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-1.5 text-start font-normal text-muted-foreground">{copy.exampleLine}</th>
            <th className={`${cell} font-normal text-muted-foreground`}>{currency}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(([label, value], index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two deductions may share a name
            <tr key={index} className="border-b">
              <th scope="row" className="py-1.5 text-start font-normal">
                {label}
              </th>
              <td className={cell}>
                <span dir="ltr">{amount(value)}</span>
              </td>
            </tr>
          ))}
          <tr className="font-medium">
            <th scope="row" className="py-1.5 text-start">
              {copy.toPay}
            </th>
            <td className={cell} data-testid="payment-rules-example-to-pay">
              <span dir="ltr">{amount(result.to_pay)}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

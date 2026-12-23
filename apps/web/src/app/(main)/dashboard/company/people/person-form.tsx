"use client";

import { useState } from "react";

import { type Choice, type PersonRecord, sendPeople } from "@/lib/company/people";
import { companyPeopleCopy, peopleError } from "@/lib/i18n/company-people-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "./form-parts";

type Draft = {
  nameEn: string;
  nameAr: string;
  jobEn: string;
  jobAr: string;
  projectId: string;
  startedOn: string;
  leftOn: string;
  accountId: string;
};

/** Add a person, or change the details of one. The HR Officer only. */
export function PersonForm({
  locale,
  person,
  projects,
  accounts,
  onClose,
  onSaved,
  onConflict,
}: {
  readonly locale: DashboardLocale;
  /** Left out when adding. */
  readonly person?: PersonRecord["person"];
  readonly projects: readonly Choice[];
  /** Members with a sign-in and no record yet. */
  readonly accounts: readonly Choice[];
  readonly onClose: () => void;
  readonly onSaved: (record: PersonRecord) => void;
  /** Someone else saved first: the caller loads the latest. */
  readonly onConflict: (text: string) => void;
}) {
  const copy = companyPeopleCopy[locale];
  const [draft, setDraft] = useState<Draft>({
    nameEn: person?.nameEn ?? "",
    nameAr: person?.nameAr ?? "",
    jobEn: person?.jobEn ?? "",
    jobAr: person?.jobAr ?? "",
    projectId: person?.projectId ?? "",
    startedOn: person?.startedOn ?? "",
    leftOn: person?.leftOn ?? "",
    accountId: person?.accountId ?? "",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  // The project or sign-in already on the record stays in its list, even when it is no longer offered to others.
  const keep = (list: readonly Choice[], id?: string | null, label?: string | null) =>
    id && label && !list.some((choice) => choice.id === id) ? [{ id, label }, ...list] : list;
  const projectChoices = keep(projects, person?.projectId, person?.projectLabel);
  const accountChoices = keep(accounts, person?.accountId, person?.accountLabel);

  async function save() {
    const value = Object.fromEntries(Object.entries(draft).map(([key, text]) => [key, text.trim() || null]));
    if (!(value.nameEn ?? value.nameAr) || !(value.jobEn ?? value.jobAr)) return setError(copy.needNameJob);
    if (value.startedOn && value.leftOn && value.leftOn < value.startedOn) return setError(copy.leftBeforeStart);
    setPending(true);
    setError(null);
    const result = await sendPeople<PersonRecord>(
      person ? `/api/company/people/${person.id}` : "/api/company/people",
      person ? "PUT" : "POST",
      { person: value, recordVersion: person?.recordVersion ?? 0 },
    );
    setPending(false);
    if (result.ok) return onSaved(result.data);
    const text = peopleError(copy, result.status, result.code);
    if (person && result.code === "VERSION_CONFLICT") return onConflict(text);
    setError(text);
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      locale={locale}
      copy={copy}
      title={person ? copy.editPerson : copy.addPerson}
      hint={copy.oneLanguage}
      error={error}
      pending={pending}
      onSubmit={() => void save()}
    >
      <FormField label={copy.nameAr}>
        <input className={fieldClass} dir="rtl" maxLength={160} value={draft.nameAr} onChange={set("nameAr")} />
      </FormField>
      <FormField label={copy.nameEn}>
        <input className={fieldClass} dir="ltr" maxLength={160} value={draft.nameEn} onChange={set("nameEn")} />
      </FormField>
      <FormField label={copy.jobAr}>
        <input className={fieldClass} dir="rtl" maxLength={120} value={draft.jobAr} onChange={set("jobAr")} />
      </FormField>
      <FormField label={copy.jobEn}>
        <input className={fieldClass} dir="ltr" maxLength={120} value={draft.jobEn} onChange={set("jobEn")} />
      </FormField>
      <FormField label={copy.project} wide>
        <select className={fieldClass} value={draft.projectId} onChange={set("projectId")}>
          <option value="">{copy.noProject}</option>
          {projectChoices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label={copy.startedOn}>
        <input className={fieldClass} type="date" value={draft.startedOn} onChange={set("startedOn")} />
      </FormField>
      {person ? (
        <FormField label={copy.leftOn} hint={copy.leftHint}>
          <input className={fieldClass} type="date" value={draft.leftOn} onChange={set("leftOn")} />
        </FormField>
      ) : null}
      <FormField label={copy.signIn} hint={copy.signInHint} wide>
        <select className={fieldClass} value={draft.accountId} onChange={set("accountId")}>
          <option value="">{copy.noSignInChoice}</option>
          {accountChoices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
      </FormField>
    </FormDialog>
  );
}

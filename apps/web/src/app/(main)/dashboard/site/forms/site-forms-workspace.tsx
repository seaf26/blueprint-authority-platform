"use client";

import { useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { siteFormCall } from "@/lib/site/forms/client";
import {
  type FormDefinition,
  formHref,
  label,
  type Party,
  projectDay,
  type SiteFormSummary,
  siteFormsCopy,
  stateLabel,
} from "@/lib/site/forms/site-forms";

const BASE = "/dashboard/site/forms";
const selectClass = "min-h-9 rounded-md border bg-background px-3 py-1 text-sm";

function errorText(code: string, copy: (typeof siteFormsCopy)[DashboardLocale]) {
  if (code === "FORBIDDEN") return copy.forbidden;
  return copy.failed;
}

/** List of a contract's site forms, with a starter for the forms the caller's side may open. */
export function SiteFormsWorkspace({
  locale,
  projectId,
  contractId,
  definitions,
  forms,
  canOpen,
  timeZone,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  definitions: FormDefinition[];
  forms: SiteFormSummary[];
  canOpen: Record<Party, boolean>;
  timeZone: string;
}) {
  const copy = siteFormsCopy[locale];
  const router = useRouter();
  const byType = useMemo(() => new Map(definitions.map((definition) => [definition.type, definition])), [definitions]);
  const openable = definitions
    .filter((definition) => canOpen[definition.opener])
    .sort((a, b) => a.paperNumber - b.paperNumber);
  const [newType, setNewType] = useState(openable[0]?.type ?? "");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [mineOnly, setMineOnly] = useState(false);

  const shown = forms.filter(
    (form) => (typeFilter === "" || form.formType === typeFilter) && (!mineOnly || form.waitingOnMe),
  );
  const waitingCount = forms.filter((form) => form.waitingOnMe).length;
  const dateText = (iso: string | null) => projectDay(iso, timeZone);

  async function start() {
    if (!newType) return;
    setStarting(true);
    setError(null);
    const result = await siteFormCall("POST", `/api/contracts/${contractId}/site-forms`, { formType: newType });
    setStarting(false);
    if (!result.ok) {
      setError(errorText(result.code, copy));
      return;
    }
    router.push(formHref(BASE, result.form.id, projectId, contractId));
  }

  const groups: { party: Party; title: string }[] = [
    { party: "contractor", title: copy.contractorForms },
    { party: "consultant", title: copy.consultantForms },
  ];

  return (
    <div className="flex flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.pageTitle}</CardTitle>
          <CardDescription>{copy.pageDescription}</CardDescription>
        </CardHeader>
        {openable.length > 0 ? (
          <CardContent className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {copy.chooseType}
              <select className={selectClass} value={newType} onChange={(event) => setNewType(event.target.value)}>
                {groups.map((group) => {
                  const options = openable.filter((definition) => definition.opener === group.party);
                  return options.length > 0 ? (
                    <optgroup key={group.party} label={group.title}>
                      {options.map((definition) => (
                        <option key={definition.type} value={definition.type}>
                          {label(definition.title, locale)} ({definition.code})
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              </select>
            </label>
            <Button type="button" onClick={start} disabled={starting || !newType}>
              {starting ? copy.starting : copy.newForm}
            </Button>
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
          </CardContent>
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.allForms}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label={copy.form}
              className={selectClass}
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="">{copy.filterAll}</option>
              {[...definitions]
                .sort((a, b) => a.paperNumber - b.paperNumber)
                .map((definition) => (
                  <option key={definition.type} value={definition.type}>
                    {label(definition.title, locale)}
                  </option>
                ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={mineOnly} onChange={(event) => setMineOnly(event.target.checked)} />
              {copy.waitingForMe} ({waitingCount})
            </label>
          </div>
          {shown.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noForms}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="px-2 py-2 text-start font-medium">{copy.number}</th>
                    <th className="px-2 py-2 text-start font-medium">{copy.form}</th>
                    <th className="px-2 py-2 text-start font-medium">{copy.summary}</th>
                    <th className="px-2 py-2 text-start font-medium">{copy.status}</th>
                    <th className="px-2 py-2 text-start font-medium">{copy.by}</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((form) => {
                    const definition = byType.get(form.formType);
                    return (
                      <tr key={form.id} className="border-b align-top">
                        <td className="px-2 py-2 whitespace-nowrap" dir="ltr">
                          {form.formNumber === null
                            ? "—"
                            : `${definition?.code ?? ""}-${String(form.formNumber).padStart(3, "0")}`}
                        </td>
                        <td className="px-2 py-2">{definition ? label(definition.title, locale) : form.formType}</td>
                        <td className="px-2 py-2">{form.summary ?? ""}</td>
                        <td className="px-2 py-2">
                          {stateLabel(definition, form.state, copy)}
                          {form.waitingOn ? (
                            <div className="text-muted-foreground text-xs">{copy.waitingOn[form.waitingOn]}</div>
                          ) : null}
                        </td>
                        <td className="px-2 py-2">
                          {form.createdBy.name}
                          <div className="text-muted-foreground text-xs" dir="ltr">
                            {dateText(form.submittedAt ?? form.createdAt)}
                          </div>
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <div className="flex gap-2">
                            <Button asChild size="sm" variant={form.waitingOnMe ? "default" : "outline"}>
                              <Link href={formHref(BASE, form.id, projectId, contractId)}>{copy.open}</Link>
                            </Button>
                            {form.state !== "draft" ? (
                              <Button asChild size="sm" variant="ghost">
                                <Link href={formHref(BASE, form.id, projectId, contractId, true)}>{copy.print}</Link>
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

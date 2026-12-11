"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
// Phone check 11 Dec 2026 (UX plan step 5): long option names must not push the list past a phone screen.
const selectClass = "min-h-9 w-full max-w-full rounded-md border bg-background px-3 py-1 text-sm sm:w-auto";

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
  highlight,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  definitions: FormDefinition[];
  forms: SiteFormSummary[];
  canOpen: Record<Party, boolean>;
  timeZone: string;
  /** A form type another page sent the person here to start (UX plan step 4); its button is marked and focused. */
  highlight?: string;
}) {
  const copy = siteFormsCopy[locale];
  const router = useRouter();
  const byType = useMemo(() => new Map(definitions.map((definition) => [definition.type, definition])), [definitions]);
  const openable = definitions
    .filter((definition) => canOpen[definition.opener])
    .sort((a, b) => a.paperNumber - b.paperNumber);
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [mineOnly, setMineOnly] = useState(false);

  const shown = forms.filter(
    (form) => (typeFilter === "" || form.formType === typeFilter) && (!mineOnly || form.waitingOnMe),
  );
  const waitingCount = forms.filter((form) => form.waitingOnMe).length;
  const dateText = (iso: string | null) => projectDay(iso, timeZone);

  const marked = openable.some((definition) => definition.type === highlight) ? highlight : undefined;
  useEffect(() => {
    if (marked) document.getElementById(`start-${marked}`)?.focus();
  }, [marked]);

  // UX plan step 4 (owner request 11 Dec 2026; owner pick 10 Dec "forms as buttons"): each form starts in one click.
  async function start(formType: string) {
    if (starting) return;
    setStarting(formType);
    setError(null);
    const result = await siteFormCall("POST", `/api/contracts/${contractId}/site-forms`, { formType });
    setStarting(null);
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
      <PageHeader locale={locale} title={copy.pageTitle} description={copy.pageDescription} />
      <Card>
        {openable.length > 0 ? (
          <>
            <CardHeader>
              <CardTitle>{copy.chooseType}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {groups.map((group) => {
                const options = openable.filter((definition) => definition.opener === group.party);
                return options.length > 0 ? (
                  <section key={group.party} className="flex flex-col gap-2" aria-label={group.title}>
                    <h3 className="text-muted-foreground text-sm font-medium">{group.title}</h3>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {options.map((definition) => (
                        <Button
                          key={definition.type}
                          id={`start-${definition.type}`}
                          type="button"
                          variant={definition.type === marked ? "default" : "outline"}
                          className="h-auto min-h-10 justify-start whitespace-normal text-start"
                          disabled={starting !== null}
                          onClick={() => start(definition.type)}
                        >
                          {starting === definition.type
                            ? copy.starting
                            : `${label(definition.title, locale)} (${definition.code})`}
                        </Button>
                      ))}
                    </div>
                  </section>
                ) : null;
              })}
              {error ? (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              ) : null}
            </CardContent>
          </>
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

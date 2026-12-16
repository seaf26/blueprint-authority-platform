"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";

const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"] as const;
type Discipline = (typeof DISCIPLINES)[number];

export type RegisterRow = {
  discipline: Discipline;
  lead_customer_account_id: string | null;
  /** The lead's display name, sent to everyone who can read the register. */
  lead_label?: string | null;
  record_version: number | null;
};

/** "Mostafa Kandil (Lead Architect)" → name and job title, so the name can stand out. */
export function splitLeadLabel(label: string): { name: string; title: string | null } {
  const match = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(label);
  return match?.[1] ? { name: match[1], title: match[2] ?? null } : { name: label, title: null };
}

/** Two initials for the round badge beside a lead's name. */
export function leadInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

/** A lead's name with a round initials badge; the job title sits underneath in small grey text. */
export function LeadName({ label, size = "md" }: { label: string; size?: "sm" | "md" }) {
  const { name, title } = splitLeadLabel(label);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className={`flex shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary ${size === "sm" ? "size-7 text-[11px]" : "size-9 text-xs"}`}
      >
        {leadInitials(name)}
      </span>
      <span className="min-w-0">
        <span className={`block truncate font-medium text-foreground ${size === "sm" ? "text-xs" : "text-sm"}`}>
          {name}
        </span>
        {title ? <span className="block truncate text-muted-foreground text-xs">{title}</span> : null}
      </span>
    </span>
  );
}
export type LeadCandidates = Partial<Record<Discipline, { customer_account_id: string; label: string }[]>>;

function csrfToken() {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

/** The consultant's project director names one lead per design discipline; this sets each discipline package up. */
export function DesignTeamPanel({
  projectId,
  locale,
  register,
  candidates,
}: {
  projectId: string;
  locale: DashboardLocale;
  register: RegisterRow[];
  /** Null when the signed-in person may not name leads: the panel then only shows who leads. */
  candidates: LeadCandidates | null;
}) {
  const copy = onboardingMessages[locale].designTeam;
  const router = useRouter();
  const [choice, setChoice] = useState<Partial<Record<Discipline, string>>>({});
  const [pending, setPending] = useState<Discipline | null>(null);
  const [message, setMessage] = useState<{ kind: "done" | "error"; text: string } | null>(null);

  const rows = DISCIPLINES.map((discipline) => register.find((row) => row.discipline === discipline) ?? null);
  const everyone = new Map<string, string>();
  for (const list of Object.values(candidates ?? {}))
    for (const person of list ?? []) everyone.set(person.customer_account_id, person.label);
  for (const row of register)
    if (row.lead_customer_account_id && row.lead_label) everyone.set(row.lead_customer_account_id, row.lead_label);
  const namedCount = rows.filter((row) => row?.lead_customer_account_id).length;

  async function assign(discipline: Discipline, row: RegisterRow | null) {
    const leadId = choice[discipline];
    if (!leadId || pending) return;
    const csrf = csrfToken();
    if (!csrf) return setMessage({ kind: "error", text: onboardingMessages[locale].common.csrfMissing });
    setPending(discipline);
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${projectId}/disciplines/${discipline}/lead`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          lead_customer_account_id: leadId,
          command_id: crypto.randomUUID(),
          expected_record_version: row?.record_version ?? 0,
        }),
      });
      if (response.ok) {
        setMessage({
          kind: "done",
          text: copy.done
            .replace("{discipline}", copy.disciplines[discipline])
            .replace("{lead}", everyone.get(leadId) ?? ""),
        });
        setChoice((current) => ({ ...current, [discipline]: undefined }));
        router.refresh();
      } else if (response.status === 401)
        setMessage({ kind: "error", text: onboardingMessages[locale].common.sessionExpired });
      else if (response.status === 403) setMessage({ kind: "error", text: copy.notEligible });
      else if (response.status === 409) setMessage({ kind: "error", text: copy.changed });
      else setMessage({ kind: "error", text: copy.failed });
    } catch {
      setMessage({ kind: "error", text: copy.failed });
    } finally {
      setPending(null);
    }
  }

  const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";
  const canName = candidates !== null;
  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{canName ? copy.description : copy.readOnlyDescription}</CardDescription>
        </div>
        <span
          className={`inline-flex w-fit shrink-0 items-center self-start rounded-full px-2.5 py-1 font-medium text-xs ${namedCount === DISCIPLINES.length ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100" : "bg-muted text-foreground"}`}
        >
          {namedCount === DISCIPLINES.length
            ? copy.allNamed
            : copy.namedCount.replace("{count}", String(namedCount)).replace("{total}", String(DISCIPLINES.length))}
        </span>
      </CardHeader>
      <CardContent className="grid gap-4">
        {message ? (
          <p className="text-sm" role={message.kind === "done" ? "status" : "alert"} aria-live="polite">
            {message.text}
          </p>
        ) : null}
        {DISCIPLINES.map((discipline, index) => {
          const row = rows[index];
          const leadId = row?.lead_customer_account_id ?? null;
          const people = candidates?.[discipline] ?? [];
          if (!row && !canName) return null;
          const actionLabel = leadId ? copy.change : copy.assign;
          return (
            <div
              key={discipline}
              className={`grid gap-3 rounded-lg border p-3 sm:items-center ${canName ? "sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto]" : "sm:grid-cols-[10rem_minmax(0,1fr)]"}`}
            >
              <p className="font-medium text-sm">{copy.disciplines[discipline]}</p>
              <div className="min-w-0">
                {leadId ? (
                  <LeadName label={everyone.get(leadId) ?? copy.assigned} />
                ) : (
                  <span className="text-muted-foreground text-sm">{copy.noLead}</span>
                )}
              </div>
              {canName ? (
                <>
                  <label className="grid gap-1 text-sm">
                    <span className="sr-only">{copy.chooseLead}</span>
                    <select
                      className={fieldClass}
                      disabled={pending !== null || people.length === 0}
                      value={choice[discipline] ?? ""}
                      onChange={(event) => setChoice((current) => ({ ...current, [discipline]: event.target.value }))}
                    >
                      <option value="">{people.length === 0 ? copy.nobodyEligible : copy.chooseLead}</option>
                      {people.map((person) => (
                        <option key={person.customer_account_id} value={person.customer_account_id}>
                          {person.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    type="button"
                    disabled={pending !== null || !choice[discipline]}
                    onClick={() => assign(discipline, row)}
                  >
                    {pending === discipline ? copy.assigning : actionLabel}
                  </Button>
                </>
              ) : null}
            </div>
          );
        })}
        {canName && Object.values(candidates ?? {}).every((list) => (list ?? []).length === 0) ? (
          <p className="text-muted-foreground text-sm">{copy.nobodyHelp}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

"use client";

import { useMemo, useState } from "react";

import Link from "next/link";
import { CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";

type ScopeKind = "company" | "project" | "tender" | "contract";

export type RoleAssignmentOptions = {
  company: { id: string; label: string };
  people: { account_id: string; label: string; email: string | null }[];
  roles: { role_id: string; permissions: Partial<Record<ScopeKind, string[]>> }[];
  places: {
    kind: ScopeKind;
    company_id: string | null;
    label: string;
    project_label: string | null;
    project_id: string | null;
    tender_id: string | null;
    contract_id: string | null;
    role_ids: string[];
  }[];
  restrictions: Record<string, string[]>;
  max_years: number;
};

const KIND_ORDER: ScopeKind[] = ["company", "project", "tender", "contract"];

// Owner decision 12 Dec 2026: a site engineer gets inspection requests only in the disciplines named on the role.
const SITE_ENGINEER_ROLE = "execution-site-engineer";
const SITE_DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"] as const;
const MEP_DISCIPLINES: readonly string[] = ["Mechanical", "Electrical", "Plumbing"];

function csrfToken() {
  const entry = document.cookie.split(";").map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice("blueprint-csrf=".length)); } catch { return null; }
}

function localDate(yearsAhead: number, daysBack = 0) {
  const date = new Date();
  date.setFullYear(date.getFullYear() + yearsAhead);
  date.setDate(date.getDate() - daysBack);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Give a colleague a role by choosing from lists; the role's abilities are filled in automatically. */
export function GiveRoleForm({ locale, options, onRoleGiven }: {
  locale: DashboardLocale;
  options: RoleAssignmentOptions;
  onRoleGiven?: (grant: { grantId: string; recordVersion: number }) => void;
}) {
  const messages = onboardingMessages[locale];
  const copy = messages.giveRole;
  const [personId, setPersonId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [placeIndex, setPlaceIndex] = useState("");
  const [until, setUntil] = useState(() => localDate(1));
  const [note, setNote] = useState("");
  const [disciplines, setDisciplines] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState<{ kind: "done" | "error"; text: string } | null>(null);
  const [given, setGiven] = useState<{ grantId: string; person: string; role: string; place: string; until: string } | null>(null);

  const roleName = (id: string) => (copy.roleNames as Record<string, string>)[id] ?? id;
  const roles = useMemo(
    () => options.roles
      .filter((role) => options.places.some((place) => place.role_ids.includes(role.role_id)))
      .map((role) => ({ ...role, name: (copy.roleNames as Record<string, string>)[role.role_id] ?? role.role_id }))
      .sort((a, b) => a.name.localeCompare(b.name, locale)),
    [options, copy.roleNames, locale],
  );
  const places = useMemo(
    () => options.places.map((place, index) => ({ place, index })).filter(({ place }) => roleId !== "" && place.role_ids.includes(roleId)),
    [options.places, roleId],
  );
  const placeName = (place: RoleAssignmentOptions["places"][number]) => {
    if (place.kind === "company") return copy.placeNames.company.replace("{company}", place.label);
    if (place.kind === "project") return place.label;
    const template = place.kind === "tender" ? copy.placeNames.tender : copy.placeNames.contract;
    return template.replace("{project}", place.project_label ?? "").replace("{label}", place.label || copy.unnamed);
  };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || uncertain) return;
    const person = options.people.find((item) => item.account_id === personId);
    const role = options.roles.find((item) => item.role_id === roleId);
    const place = placeIndex === "" ? undefined : options.places[Number(placeIndex)];
    const permissionIds = role && place ? role.permissions[place.kind] ?? [] : [];
    const untilTime = Date.parse(`${until}T23:59:59`);
    if (!person || !role || !place?.role_ids.includes(role.role_id) || permissionIds.length === 0) {
      return setMessage({ kind: "error", text: copy.incomplete });
    }
    const namesDisciplines = role.role_id === SITE_ENGINEER_ROLE;
    if (namesDisciplines && disciplines.length === 0) return setMessage({ kind: "error", text: copy.disciplinesMissing });
    if (!Number.isFinite(untilTime) || untilTime <= Date.now() || until > localDate(options.max_years, 1)) {
      return setMessage({ kind: "error", text: copy.untilInvalid });
    }
    const csrf = csrfToken();
    if (!csrf) return setMessage({ kind: "error", text: messages.common.csrfMissing });

    const scope: Record<string, string> = { kind: place.kind };
    if (place.kind === "company") scope.companyId = place.company_id ?? "";
    else scope.projectId = place.project_id ?? "";
    if (place.kind === "tender") scope.tenderId = place.tender_id ?? "";
    if (place.kind === "contract") scope.contractId = place.contract_id ?? "";

    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/access-grants", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          targetAccountId: person.account_id,
          roleId: role.role_id,
          permissionIds,
          scope,
          effectiveFrom: new Date().toISOString(),
          effectiveUntil: new Date(untilTime).toISOString(),
          context: {},
          restrictions: namesDisciplines
            ? { ...options.restrictions, disciplines: SITE_DISCIPLINES.filter((name) => disciplines.includes(name)) }
            : options.restrictions,
          reason: note.trim() || copy.defaultReason,
        }),
      });
      const result = await response.json().catch(() => null);
      if (response.status === 201 && result?.status === "issued" && typeof result.grantId === "string") {
        setMessage(null);
        setGiven({
          grantId: result.grantId,
          person: person.label,
          role: roleName(role.role_id),
          place: placeName(place),
          until: new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en", { dateStyle: "long" }).format(new Date(untilTime)),
        });
        setPersonId("");
        setRoleId("");
        setPlaceIndex("");
        setNote("");
        setDisciplines([]);
        setUntil(localDate(1));
        onRoleGiven?.({ grantId: result.grantId, recordVersion: Number(result.recordVersion) });
      } else if (response.status === 401) setMessage({ kind: "error", text: messages.common.sessionExpired });
      else if (response.status === 403 || response.status === 404) setMessage({ kind: "error", text: copy.refused });
      else if (response.status === 409) setMessage({ kind: "error", text: copy.conflict });
      else if (response.status === 422) setMessage({ kind: "error", text: messages.common.invalid });
      else {
        setUncertain(true);
        setMessage({ kind: "error", text: copy.uncertain });
      }
    } catch {
      setUncertain(true);
      setMessage({ kind: "error", text: copy.uncertain });
    } finally {
      setPending(false);
    }
  }

  if (options.people.length === 0) {
    return (
      <div className="grid gap-2 text-sm">
        <p>{copy.noPeople}</p>
        <p><Link className="underline underline-offset-4" href="/dashboard/company/members">{copy.inviteLink}</Link></p>
      </div>
    );
  }
  if (roles.length === 0) return <p className="text-sm">{copy.noRoles}</p>;

  if (given) {
    const rows: [string, string][] = [
      [copy.donePerson, given.person],
      [copy.doneRole, given.role],
      [copy.donePlace, given.place],
      [copy.doneUntil, given.until],
    ];
    return (
      <div
        role="status"
        aria-live="polite"
        className="grid gap-4 rounded-xl border border-emerald-600/30 bg-emerald-50 p-5 text-emerald-950 dark:border-emerald-400/30 dark:bg-emerald-950/40 dark:text-emerald-50"
      >
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
            <CircleCheck className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-base">{copy.doneTitle}</p>
            <p className="text-sm opacity-90">
              {copy.done.replace("{person}", given.person).replace("{role}", given.role).replace("{place}", given.place)}
            </p>
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-2 rounded-lg bg-background/70 p-4 text-sm text-foreground sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm opacity-90">{copy.doneNext}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => setGiven(null)}>{copy.giveAnother}</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => document.getElementById(`grant-${given.grantId}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
          >
            {copy.seeInList}
          </Button>
        </div>
      </div>
    );
  }

  const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";
  return (
    <form onSubmit={submit} className="grid gap-5">
      <fieldset disabled={pending || uncertain} className="contents">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm">{copy.person}
            <select className={fieldClass} required value={personId} onChange={(event) => setPersonId(event.target.value)}>
              <option value="">{copy.personPlaceholder}</option>
              {options.people.map((person) => (
                <option key={person.account_id} value={person.account_id}>{person.email ? `${person.label} (${person.email})` : person.label}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm">{copy.role}
            <select className={fieldClass} required value={roleId} onChange={(event) => { setRoleId(event.target.value); setPlaceIndex(""); }}>
              <option value="">{copy.rolePlaceholder}</option>
              {roles.map((role) => <option key={role.role_id} value={role.role_id}>{role.name}</option>)}
            </select>
          </label>
        </div>
        <label className="grid gap-1.5 text-sm">{copy.place}
          <select className={fieldClass} required value={placeIndex} disabled={roleId === ""} onChange={(event) => setPlaceIndex(event.target.value)}>
            <option value="">{roleId === "" ? copy.placeChooseRoleFirst : copy.placePlaceholder}</option>
            {KIND_ORDER.map((kind) => {
              const ofKind = places.filter(({ place }) => place.kind === kind);
              return ofKind.length === 0 ? null : (
                <optgroup key={kind} label={copy.placeKinds[kind]}>
                  {ofKind.map(({ place, index }) => <option key={index} value={String(index)}>{placeName(place)}</option>)}
                </optgroup>
              );
            })}
          </select>
        </label>
        <p className="-mt-3 text-muted-foreground text-xs">{copy.placeHelp}</p>
        {roleId === SITE_ENGINEER_ROLE ? (
          <fieldset className="grid gap-2 text-sm">
            <legend className="mb-1.5">{copy.disciplines}</legend>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={MEP_DISCIPLINES.every((name) => disciplines.includes(name))}
                onChange={(event) =>
                  setDisciplines((current) =>
                    event.target.checked
                      ? [...new Set([...current, ...MEP_DISCIPLINES])]
                      : current.filter((name) => !MEP_DISCIPLINES.includes(name)),
                  )
                }
              />
              {copy.disciplineMep}
            </label>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {SITE_DISCIPLINES.map((name) => (
                <label key={name} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={disciplines.includes(name)}
                    onChange={(event) =>
                      setDisciplines((current) =>
                        event.target.checked ? [...current, name] : current.filter((other) => other !== name),
                      )
                    }
                  />
                  {copy.disciplineNames[name]}
                </label>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">{copy.disciplinesHelp}</p>
          </fieldset>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm">{copy.until}
            <input type="date" className={fieldClass} required value={until} min={localDate(0, -1)} max={localDate(options.max_years, 1)} onChange={(event) => setUntil(event.target.value)} />
          </label>
          <label className="grid gap-1.5 text-sm">{copy.note}
            <input className={fieldClass} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
          </label>
        </div>
        <p className="-mt-3 text-muted-foreground text-xs">{copy.untilHelp}</p>
      </fieldset>
      {message ? <p className="text-sm" role={message.kind === "done" ? "status" : "alert"} aria-live="polite">{message.text}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || uncertain}>{pending ? copy.submitting : copy.submit}</Button>
        <span className="text-muted-foreground text-xs">{copy.automatic}</span>
      </div>
    </form>
  );
}

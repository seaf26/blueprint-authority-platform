"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { CircleAlert, CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";

import { MultiPicker, type PickerOption } from "./multi-picker";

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
  committee_ai_review?: boolean | null;
};

const KIND_ORDER: ScopeKind[] = ["company", "project", "tender", "contract"];

// Owner decision 12 Dec 2026: a site engineer gets inspection requests only in the disciplines named on the role.
const SITE_ENGINEER_ROLE = "execution-site-engineer";
const SITE_DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"] as const;
const MEP_DISCIPLINES: readonly string[] = ["Mechanical", "Electrical", "Plumbing"];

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

function localDate(yearsAhead: number, daysBack = 0) {
  const date = new Date();
  date.setFullYear(date.getFullYear() + yearsAhead);
  date.setDate(date.getDate() - daysBack);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type RowStatus = "given" | "updated" | "refused" | "conflict" | "invalid" | "uncertain" | "skipped";
type ResultRow = {
  key: string;
  personId: string;
  placeIndex: number;
  person: string;
  place: string;
  status: RowStatus;
  grantId?: string;
};

/** Give one role to one or more colleagues on one or more places; the role's abilities are filled in automatically. */
/** A role someone already holds, as the Roles already given list reads it. */
export type HeldRole = {
  accountId: string;
  roleId: string;
  scope: {
    kind: ScopeKind;
    companyId: string | null;
    projectId: string | null;
    tenderId: string | null;
    contractId: string | null;
  };
  grantId?: string;
  recordVersion?: number;
  disciplines?: string[];
};

export function GiveRoleForm({
  locale,
  options,
  held = [],
  onRoleGiven,
}: {
  locale: DashboardLocale;
  options: RoleAssignmentOptions;
  held?: HeldRole[];
  onRoleGiven?: (grant: { grantId: string; recordVersion: number }) => void;
}) {
  const messages = onboardingMessages[locale];
  const copy = messages.giveRole;
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [roleId, setRoleId] = useState("");
  const [placeIndexes, setPlaceIndexes] = useState<string[]>([]);
  const [until, setUntil] = useState(() => localDate(1));
  const [note, setNote] = useState("");
  const [disciplines, setDisciplines] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; count: number } | null>(null);
  const [message, setMessage] = useState<{ kind: "done" | "error"; text: string } | null>(null);
  const [outcome, setOutcome] = useState<{
    roleId: string;
    untilTime: number;
    rows: ResultRow[];
    updatedTo?: string[];
  } | null>(null);
  const pending = progress !== null;
  const router = useRouter();
  // Held places the administrator unticked: their disciplines stay as they are.
  const [skipHeld, setSkipHeld] = useState<string[]>([]);

  const roleName = (id: string) => (copy.roleNames as Record<string, string>)[id] ?? id;
  const roles = useMemo(
    () =>
      options.roles
        .filter((role) => options.places.some((place) => place.role_ids.includes(role.role_id)))
        .map((role) => ({ ...role, name: (copy.roleNames as Record<string, string>)[role.role_id] ?? role.role_id }))
        .sort((a, b) => a.name.localeCompare(b.name, locale)),
    [options, copy.roleNames, locale],
  );
  const placeName = (place: RoleAssignmentOptions["places"][number]) => {
    if (place.kind === "company") return copy.placeNames.company.replace("{company}", place.label);
    if (place.kind === "project") return place.label;
    const template = place.kind === "tender" ? copy.placeNames.tender : copy.placeNames.contract;
    return template.replace("{project}", place.project_label ?? "").replace("{label}", place.label || copy.unnamed);
  };

  const personOptions: PickerOption[] = options.people.map((person) => ({
    value: person.account_id,
    label: person.label,
    detail: person.email,
  }));
  const roleOptions: PickerOption[] = roles.map((role) => ({ value: role.role_id, label: role.name }));
  const placeOptions: PickerOption[] = KIND_ORDER.flatMap((kind) =>
    options.places
      .map((place, index) => ({ place, index }))
      .filter(({ place }) => place.kind === kind && roleId !== "" && place.role_ids.includes(roleId))
      .map(({ place, index }) => ({ value: String(index), label: placeName(place), group: copy.placeKinds[kind] })),
  );
  // Owner request 19 Dec 2026: places where every chosen person already has this role show ticked and cannot be given
  // again. A role for the whole company covers every place, so then they all show ticked.
  const heldPlaces = useMemo(() => {
    const result = new Map<string, "given" | "company">();
    if (roleId === "" || personIds.length === 0) return result;
    const mine = (personId: string) => held.filter((grant) => grant.accountId === personId && grant.roleId === roleId);
    options.places.forEach((place, index) => {
      if (!place.role_ids.includes(roleId)) return;
      let viaCompany = true;
      const everyone = personIds.every((personId) => {
        const grants = mine(personId);
        if (place.kind !== "company" && grants.some((grant) => grant.scope.kind === "company")) return true;
        viaCompany = false;
        return grants.some(
          (grant) =>
            grant.scope.kind === place.kind &&
            (grant.scope.companyId ?? null) === (place.kind === "company" ? place.company_id : null) &&
            (grant.scope.projectId ?? null) === (place.kind === "company" ? null : place.project_id) &&
            (grant.scope.tenderId ?? null) === place.tender_id &&
            (grant.scope.contractId ?? null) === place.contract_id,
        );
      });
      if (everyone) result.set(String(index), viaCompany ? "company" : "given");
    });
    return result;
  }, [held, options.places, personIds, roleId]);
  const heldGrant = (personId: string, index: string) => {
    const place = options.places[Number(index)];
    if (!place || place.kind === "company") return undefined;
    return held.find(
      (grant) =>
        grant.accountId === personId &&
        grant.roleId === roleId &&
        grant.scope.kind === place.kind &&
        (grant.scope.projectId ?? null) === place.project_id &&
        (grant.scope.tenderId ?? null) === place.tender_id &&
        (grant.scope.contractId ?? null) === place.contract_id,
    );
  };
  const disciplineList = (names: string[] | undefined) =>
    (names ?? [])
      .flatMap((name) => (name === "ALL_DISCIPLINES" ? [...SITE_DISCIPLINES] : [name]))
      .filter((name, position, all) => all.indexOf(name) === position);
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((name) => b.includes(name));
  // Owner request 20 Dec 2026: a site engineer who already has the role here can have its disciplines changed in one step.
  const updatable =
    roleId === SITE_ENGINEER_ROLE
      ? [...heldPlaces.entries()]
          .filter(([index, how]) => how === "given" && !skipHeld.includes(index))
          .flatMap(([index]) =>
            personIds.flatMap((personId) => {
              const grant = heldGrant(personId, index);
              return grant?.grantId && grant.recordVersion ? [{ personId, placeIndex: Number(index), grant }] : [];
            }),
          )
      : [];
  const updatePairs = updatable.filter(
    ({ grant }) => disciplines.length > 0 && !sameSet(disciplineList(grant.disciplines), disciplines),
  );
  const disciplineNames = (names: string[]) =>
    SITE_DISCIPLINES.filter((name) => names.includes(name))
      .map((name) => copy.disciplineNames[name])
      .join(locale === "ar" ? "، " : ", ");
  const placeChoices: PickerOption[] = placeOptions.map((option) => {
    const how = heldPlaces.get(option.value);
    if (!how) return option;
    if (how === "company") return { ...option, detail: copy.heldViaCompany };
    const grant = personIds.length === 1 ? heldGrant(personIds[0], option.value) : undefined;
    const names = roleId === SITE_ENGINEER_ROLE ? disciplineList(grant?.disciplines) : [];
    return {
      ...option,
      detail: names.length > 0 ? copy.heldDisciplines.replace("{list}", disciplineNames(names)) : copy.heldAlready,
    };
  });
  const shownPlaces = [
    ...new Set([
      ...placeIndexes.filter((index) => !heldPlaces.has(index)),
      ...[...heldPlaces.keys()].filter((index) => !skipHeld.includes(index)),
    ]),
  ];
  // Start from the disciplines the engineer already has, so the form shows what is there now.
  const personKey = personIds.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: refill only when the colleague or role changes.
  useEffect(() => {
    setSkipHeld([]);
    if (roleId !== SITE_ENGINEER_ROLE || personIds.length !== 1) return;
    const first = [...heldPlaces.entries()].find(([, how]) => how === "given");
    const names = first ? disciplineList(heldGrant(personIds[0], first[0])?.disciplines) : [];
    if (names.length > 0) setDisciplines(names);
  }, [personKey, roleId]);
  const pairCount = personIds.length * placeIndexes.filter((index) => !heldPlaces.has(index)).length;
  const pickerCopy = {
    search: copy.search,
    noMatch: copy.noMatch,
    selectAll: copy.selectAll,
    clearAll: copy.clearAll,
    selectedCount: copy.selectedCount,
    remove: copy.remove,
  };

  function chooseRole(next: string) {
    setRoleId(next);
    // Keep only the places where the new role can be given.
    setPlaceIndexes((current) => current.filter((index) => options.places[Number(index)]?.role_ids.includes(next)));
    if (next !== SITE_ENGINEER_ROLE) setDisciplines([]);
  }

  async function giveAll(pairs: { personId: string; placeIndex: number }[], earlier: ResultRow[] = []) {
    const role = options.roles.find((item) => item.role_id === roleId);
    const untilTime = Date.parse(`${until}T23:59:59`);
    if (!role || pairs.length === 0) return setMessage({ kind: "error", text: copy.incomplete });
    const namesDisciplines = role.role_id === SITE_ENGINEER_ROLE;
    if (namesDisciplines && disciplines.length === 0)
      return setMessage({ kind: "error", text: copy.disciplinesMissing });
    if (!Number.isFinite(untilTime) || untilTime <= Date.now() || until > localDate(options.max_years, 1)) {
      return setMessage({ kind: "error", text: copy.untilInvalid });
    }
    const csrf = csrfToken();
    if (!csrf) return setMessage({ kind: "error", text: messages.common.csrfMissing });

    setMessage(null);
    setProgress({ done: 0, count: pairs.length });
    const rows: ResultRow[] = [...earlier];
    let stop = false;
    for (const [position, pair] of pairs.entries()) {
      const person = options.people.find((item) => item.account_id === pair.personId);
      const place = options.places[pair.placeIndex];
      const row: ResultRow = {
        key: `${pair.personId}:${pair.placeIndex}`,
        personId: pair.personId,
        placeIndex: pair.placeIndex,
        person: person?.label ?? pair.personId,
        place: place ? placeName(place) : "",
        status: "skipped",
      };
      rows.push(row);
      const permissionIds = place ? (role.permissions[place.kind] ?? []) : [];
      if (stop || !person || !place?.role_ids.includes(role.role_id) || permissionIds.length === 0) {
        if (!stop && person && place) row.status = "refused";
        continue;
      }
      const scope: Record<string, string> = { kind: place.kind };
      if (place.kind === "company") scope.companyId = place.company_id ?? "";
      else scope.projectId = place.project_id ?? "";
      if (place.kind === "tender") scope.tenderId = place.tender_id ?? "";
      if (place.kind === "contract") scope.contractId = place.contract_id ?? "";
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
          row.status = "given";
          row.grantId = result.grantId;
          onRoleGiven?.({ grantId: result.grantId, recordVersion: Number(result.recordVersion) });
        } else if (response.status === 401) {
          // Signed out: nothing after this can succeed, so stop and say so.
          stop = true;
          setMessage({ kind: "error", text: messages.common.sessionExpired });
        } else if (response.status === 403 || response.status === 404) row.status = "refused";
        else if (response.status === 409) row.status = "conflict";
        else if (response.status === 422) row.status = "invalid";
        else row.status = "uncertain";
      } catch {
        row.status = "uncertain";
      }
      setProgress({ done: position + 1, count: pairs.length });
    }
    setProgress(null);
    if (rows.every((row) => row.status === "skipped")) return;
    setOutcome({ roleId: role.role_id, untilTime, rows });
  }

  /** Changes the disciplines on roles the engineer already holds; null when nothing may continue. */
  async function updateAll(): Promise<ResultRow[] | null> {
    if (updatePairs.length === 0) return [];
    if (disciplines.length === 0) {
      setMessage({ kind: "error", text: copy.disciplinesMissing });
      return null;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage({ kind: "error", text: messages.common.csrfMissing });
      return null;
    }
    setMessage(null);
    setProgress({ done: 0, count: updatePairs.length });
    const rows: ResultRow[] = [];
    for (const [position, pair] of updatePairs.entries()) {
      const person = options.people.find((item) => item.account_id === pair.personId);
      const place = options.places[pair.placeIndex];
      const row: ResultRow = {
        key: `update:${pair.personId}:${pair.placeIndex}`,
        personId: pair.personId,
        placeIndex: pair.placeIndex,
        person: person?.label ?? pair.personId,
        place: place ? placeName(place) : "",
        status: "uncertain",
      };
      rows.push(row);
      try {
        const response = await fetch(`/api/access-grants/${pair.grant.grantId}/disciplines`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            expectedRecordVersion: pair.grant.recordVersion,
            disciplines: SITE_DISCIPLINES.filter((name) => disciplines.includes(name)),
            reason: note.trim() || copy.updateReason,
          }),
        });
        const result = await response.json().catch(() => null);
        if (response.ok && result?.status === "changed") {
          row.status = "updated";
          row.grantId = typeof result.grantId === "string" ? result.grantId : undefined;
        } else if (response.status === 401) {
          setProgress(null);
          setMessage({ kind: "error", text: messages.common.sessionExpired });
          return null;
        } else if (response.status === 404) row.status = "refused";
        else if (response.status === 422) row.status = "invalid";
      } catch {
        row.status = "uncertain";
      }
      setProgress({ done: position + 1, count: updatePairs.length });
    }
    setProgress(null);
    return rows;
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fresh = placeIndexes.filter((index) => !heldPlaces.has(index));
    if (personIds.length === 0 || roleId === "") return setMessage({ kind: "error", text: copy.incomplete });
    if (fresh.length === 0 && updatePairs.length === 0)
      return setMessage({ kind: "error", text: updatable.length > 0 ? copy.nothingToChange : copy.incomplete });
    void (async () => {
      const updated = await updateAll();
      if (updated === null) return;
      if (fresh.length === 0) {
        setOutcome({ roleId, untilTime: Date.parse(`${until}T23:59:59`), rows: updated, updatedTo: [...disciplines] });
        router.refresh();
        return;
      }
      await giveAll(
        personIds.flatMap((personId) => fresh.map((index) => ({ personId, placeIndex: Number(index) }))),
        updated,
      );
      if (updated.length > 0) router.refresh();
    })();
  }

  function startAgain() {
    setOutcome(null);
    setPersonIds([]);
    setRoleId("");
    setPlaceIndexes([]);
    setNote("");
    setDisciplines([]);
    setSkipHeld([]);
    setUntil(localDate(1));
  }

  if (options.people.length === 0) {
    return (
      <div className="grid gap-2 text-sm">
        <p>{copy.noPeople}</p>
        <p>
          <Link className="underline underline-offset-4" href="/dashboard/company/members">
            {copy.inviteLink}
          </Link>
        </p>
      </div>
    );
  }
  if (roles.length === 0) return <p className="text-sm">{copy.noRoles}</p>;

  if (outcome) {
    // Names and dates follow the language chosen now, not the one in use when the roles were given.
    const outcomeRole = roleName(outcome.roleId);
    const outcomeUntil = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en", { dateStyle: "long" }).format(
      new Date(outcome.untilTime),
    );
    const rowPlace = (row: ResultRow) => {
      const place = options.places[row.placeIndex];
      return place ? placeName(place) : row.place;
    };
    const given = outcome.rows.filter((row) => row.status === "given" || row.status === "updated");
    // Only clear refusals are offered again; an unconfirmed one may already exist and is checked in the list instead.
    const retryable = outcome.rows.filter((row) => row.status === "skipped" || row.status === "invalid");
    const allGiven = given.length === outcome.rows.length;
    const statusLabel: Record<RowStatus, string> = {
      given: copy.rowGiven,
      updated: copy.rowUpdated,
      refused: copy.rowRefused,
      conflict: copy.rowConflict,
      invalid: copy.rowInvalid,
      uncertain: copy.rowUncertain,
      skipped: copy.rowSkipped,
    };
    const single = allGiven && given.length === 1 ? given[0] : null;
    let title = copy.partialTitle.replace("{ok}", String(given.length)).replace("{count}", String(outcome.rows.length));
    let lead = copy.partialBody;
    if (single) {
      title = copy.doneTitle;
      lead = copy.done
        .replace("{person}", single.person)
        .replace("{role}", outcomeRole)
        .replace("{place}", rowPlace(single));
    } else if (allGiven) {
      title = copy.doneManyTitle.replace("{count}", String(given.length));
      lead = copy.doneMany.replace("{role}", outcomeRole);
    }
    if (allGiven && outcome.updatedTo && given.every((row) => row.status === "updated")) {
      title = copy.updatedTitle;
      lead = copy.updatedLead.replace("{list}", disciplineNames(outcome.updatedTo));
    }
    const tone = allGiven
      ? "border-emerald-600/30 bg-emerald-50 text-emerald-950 dark:border-emerald-400/30 dark:bg-emerald-950/40 dark:text-emerald-50"
      : "border-amber-600/30 bg-amber-50 text-amber-950 dark:border-amber-400/30 dark:bg-amber-950/40 dark:text-amber-50";
    const firstGrant = given[0]?.grantId;
    return (
      <div role="status" aria-live="polite" className={`grid gap-4 rounded-xl border p-5 ${tone}`}>
        <div className="flex items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-full text-white ${allGiven ? "bg-emerald-600" : "bg-amber-600"}`}
          >
            {allGiven ? <CircleCheck className="size-6" aria-hidden /> : <CircleAlert className="size-6" aria-hidden />}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-base">{title}</p>
            <p className="text-sm opacity-90">{lead}</p>
          </div>
        </div>
        <div className="grid gap-3 rounded-lg bg-background/70 p-4 text-sm text-foreground">
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground text-xs">{copy.doneRole}</dt>
              <dd className="font-medium">{outcomeRole}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">{copy.doneUntil}</dt>
              <dd className="font-medium">{outcomeUntil}</dd>
            </div>
          </dl>
          <ul className="grid divide-y rounded-md border">
            {outcome.rows.map((row) => (
              <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{row.person}</span>
                  <span className="text-muted-foreground"> · {rowPlace(row)}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-xs ${row.status === "given" || row.status === "updated" ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100" : "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"}`}
                >
                  {row.status === "given" || row.status === "updated" ? (
                    <CircleCheck className="size-3.5" aria-hidden />
                  ) : (
                    <CircleAlert className="size-3.5" aria-hidden />
                  )}
                  {statusLabel[row.status]}
                </span>
              </li>
            ))}
          </ul>
        </div>
        {given.length > 0 ? <p className="text-sm opacity-90">{copy.doneNext}</p> : null}
        <div className="flex flex-wrap gap-3">
          {retryable.length > 0 ? (
            <Button
              type="button"
              onClick={() =>
                void giveAll(retryable.map((row) => ({ personId: row.personId, placeIndex: row.placeIndex })))
              }
              disabled={pending}
            >
              {pending && progress
                ? copy.submittingMany
                    .replace("{done}", String(progress.done))
                    .replace("{count}", String(progress.count))
                : copy.retryFailed}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={retryable.length > 0 ? "outline" : "default"}
            onClick={startAgain}
            disabled={pending}
          >
            {copy.giveAnother}
          </Button>
          {firstGrant ? (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                document.getElementById(`grant-${firstGrant}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
              }
            >
              {copy.seeInList}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";
  let submitLabel = pairCount > 1 ? copy.submitMany.replace("{count}", String(pairCount)) : copy.submit;
  if (pairCount === 0 && updatePairs.length > 0)
    submitLabel =
      updatePairs.length > 1 ? copy.updateSubmitMany.replace("{count}", String(updatePairs.length)) : copy.updateSubmit;
  if (progress) {
    submitLabel =
      progress.count === 1
        ? copy.submitting
        : copy.submittingMany.replace("{done}", String(progress.done)).replace("{count}", String(progress.count));
  }
  return (
    // The pickers are not plain inputs, so this form keeps no device draft.
    <form onSubmit={submit} className="grid gap-5" data-no-draft="">
      <fieldset disabled={pending} className="contents">
        <div className="grid gap-4 sm:grid-cols-2">
          <MultiPicker
            label={copy.people}
            placeholder={copy.peoplePlaceholder}
            options={personOptions}
            value={personIds}
            onChange={setPersonIds}
            copy={pickerCopy}
            disabled={pending}
          />
          <MultiPicker
            single
            label={copy.role}
            placeholder={copy.rolePlaceholder}
            options={roleOptions}
            value={roleId === "" ? [] : [roleId]}
            onChange={(next) => chooseRole(next[0] ?? "")}
            copy={pickerCopy}
            disabled={pending}
          />
        </div>
        <div className="grid gap-1.5">
          <MultiPicker
            label={copy.places}
            placeholder={roleId === "" ? copy.placeChooseRoleFirst : copy.placesPlaceholder}
            options={placeChoices}
            value={shownPlaces}
            onChange={(next) => {
              setPlaceIndexes(next.filter((index) => !heldPlaces.has(index)));
              // A site engineer's held place can be unticked to leave its disciplines as they are.
              if (roleId === SITE_ENGINEER_ROLE)
                setSkipHeld([...heldPlaces.keys()].filter((index) => !next.includes(index)));
            }}
            copy={pickerCopy}
            disabled={pending || roleId === ""}
          />
          <p className="text-muted-foreground text-xs">{copy.placeHelp}</p>
        </div>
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
          <label className="grid gap-1.5 text-sm">
            {copy.until}
            <input
              type="date"
              className={fieldClass}
              required
              value={until}
              min={localDate(0, -1)}
              max={localDate(options.max_years, 1)}
              onChange={(event) => setUntil(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            {copy.note}
            <input
              className={fieldClass}
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
        </div>
        <p className="-mt-3 text-muted-foreground text-xs">{copy.untilHelp}</p>
      </fieldset>
      {pairCount > 0 ? (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-sm">
          {pairCount === 1
            ? copy.summaryOne
            : copy.summaryMany
                .replace("{count}", String(pairCount))
                .replace("{people}", String(personIds.length))
                .replace("{places}", String(placeIndexes.filter((index) => !heldPlaces.has(index)).length))}
        </p>
      ) : null}
      {updatable.length > 0 ? (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-sm">
          {copy.updateSummary.replace("{count}", String(new Set(updatable.map((pair) => pair.placeIndex)).size))}
        </p>
      ) : null}
      {message ? (
        <p className="text-sm" role={message.kind === "done" ? "status" : "alert"} aria-live="polite">
          {message.text}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        <span className="text-muted-foreground text-xs">{copy.automatic}</span>
      </div>
    </form>
  );
}

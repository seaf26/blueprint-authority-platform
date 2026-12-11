"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import {
  areaInputValue,
  formatArea,
  formatBudget,
  LOCATION_MAX,
  moneyInputValue,
  PROJECT_TYPES,
  type ProjectProfile,
  type ProjectType,
  parseAreaInput,
  parseMoneyInput,
  profileRequest,
} from "./project-profile.mjs";

const field = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm";

/**
 * Stitch M1 project profile on the project overview. Everyone who can open the project sees it; the budget only
 * reaches the Owner's company (owner decision 2026-12-06). The Owner CEO or Project Manager can edit it here.
 */
export function ProjectProfileCard({
  locale,
  projectId,
  profile,
  defaultCurrency,
}: {
  locale: DashboardLocale;
  projectId: string;
  profile: ProjectProfile;
  defaultCurrency: string | null;
}) {
  const copy = dashboardMessages[locale].projectProfile;
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [type, setType] = useState<ProjectType | "">(profile.type ?? "");
  const [location, setLocation] = useState(profile.location ?? "");
  const [budget, setBudget] = useState(moneyInputValue(profile.budget?.minor ?? null));
  const [currency, setCurrency] = useState(profile.budget?.currency ?? defaultCurrency ?? "EGP");
  const [siteArea, setSiteArea] = useState(areaInputValue(profile.siteArea));
  const [gfa, setGfa] = useState(areaInputValue(profile.gfa));
  const [state, setState] = useState<"idle" | "saving">("idle");
  const [message, setMessage] = useState<"" | "saved" | "failed" | "denied" | "conflict" | "invalid">("");

  const budgetMinor = parseMoneyInput(budget);
  const siteAreaValue = parseAreaInput(siteArea);
  const gfaValue = parseAreaInput(gfa);
  const currencyValid = /^[A-Z]{3}$/.test(currency);
  const valid =
    budgetMinor !== undefined &&
    siteAreaValue !== undefined &&
    gfaValue !== undefined &&
    (budgetMinor === null || currencyValid) &&
    location.trim().length <= LOCATION_MAX;
  const notSet = <span className="text-muted-foreground">{copy.notSet}</span>;

  function reset() {
    setType(profile.type ?? "");
    setLocation(profile.location ?? "");
    setBudget(moneyInputValue(profile.budget?.minor ?? null));
    setCurrency(profile.budget?.currency ?? defaultCurrency ?? "EGP");
    setSiteArea(areaInputValue(profile.siteArea));
    setGfa(areaInputValue(profile.gfa));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || budgetMinor === undefined || siteAreaValue === undefined || gfaValue === undefined) {
      setMessage("invalid");
      return;
    }
    const token = csrfToken();
    if (!token) {
      setMessage("failed");
      return;
    }
    setState("saving");
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
        body: JSON.stringify(
          profileRequest(profile.version, {
            type,
            location,
            budgetMinor: profile.budgetVisible ? budgetMinor : null,
            currency,
            siteArea: siteAreaValue,
            gfa: gfaValue,
          }),
        ),
      });
      if (response.status === 409) {
        setMessage("conflict");
        router.refresh();
        return;
      }
      if (response.status === 403) {
        setMessage("denied");
        return;
      }
      if (!response.ok) {
        setMessage(response.status === 422 ? "invalid" : "failed");
        return;
      }
      setEditing(false);
      setMessage("saved");
      router.refresh();
    } catch {
      setMessage("failed");
    } finally {
      setState("idle");
    }
  }

  return (
    <Card id="profile" className="scroll-mt-16">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{profile.budgetVisible ? copy.description : copy.descriptionNoBudget}</CardDescription>
        {profile.canEdit && !editing ? (
          <CardAction>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                reset();
                setMessage("");
                setEditing(true);
              }}
            >
              {copy.edit}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {editing ? (
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" aria-label={copy.title}>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor="profile-type">
                {copy.type}
              </label>
              <select
                id="profile-type"
                className={field}
                value={type}
                onChange={(event) => setType(event.target.value as ProjectType | "")}
                disabled={state === "saving"}
              >
                <option value="">{copy.notSet}</option>
                {PROJECT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {copy.types[value]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor="profile-location">
                {copy.location}
              </label>
              <input
                id="profile-location"
                className={field}
                dir="auto"
                maxLength={LOCATION_MAX}
                value={location}
                placeholder={copy.locationHint}
                onChange={(event) => setLocation(event.target.value)}
                disabled={state === "saving"}
              />
            </div>
            {profile.budgetVisible ? (
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <label className="text-sm font-medium" htmlFor="profile-budget">
                  {copy.budget}
                </label>
                <div className="flex gap-2">
                  <input
                    id="profile-budget"
                    className={field}
                    dir="ltr"
                    inputMode="decimal"
                    value={budget}
                    placeholder={copy.budgetHint}
                    onChange={(event) => setBudget(event.target.value)}
                    aria-invalid={budgetMinor === undefined}
                    aria-describedby="profile-budget-note"
                    disabled={state === "saving"}
                  />
                  <input
                    aria-label={copy.currency}
                    className={`${field} w-24`}
                    dir="ltr"
                    maxLength={3}
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value.toUpperCase())}
                    aria-invalid={budgetMinor !== null && !currencyValid}
                    disabled={state === "saving"}
                  />
                </div>
                <p id="profile-budget-note" className="text-muted-foreground text-xs">
                  {budgetMinor === undefined ? copy.budgetInvalid : copy.budgetNote}
                </p>
              </div>
            ) : null}
            <AreaField
              id="profile-site-area"
              label={copy.siteArea}
              value={siteArea}
              invalid={siteAreaValue === undefined}
              invalidText={copy.areaInvalid}
              hint={copy.areaHint}
              onChange={setSiteArea}
              disabled={state === "saving"}
            />
            <AreaField
              id="profile-gfa"
              label={copy.gfa}
              value={gfa}
              invalid={gfaValue === undefined}
              invalidText={copy.areaInvalid}
              hint={copy.areaHint}
              onChange={setGfa}
              disabled={state === "saving"}
            />
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit" size="sm" disabled={!valid || state === "saving"}>
                {state === "saving" ? copy.saving : copy.save}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditing(false);
                  setMessage("");
                }}
                disabled={state === "saving"}
              >
                {copy.cancel}
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            <Fact label={copy.type}>{profile.type ? copy.types[profile.type] : notSet}</Fact>
            <Fact label={copy.location}>{profile.location ? <bdi dir="auto">{oneLanguage(profile.location, locale)}</bdi> : notSet}</Fact>
            {profile.budgetVisible ? (
              <Fact label={copy.budget}>
                {profile.budget ? (
                  <bdi className="tabular-nums">
                    {formatBudget(profile.budget.minor, profile.budget.currency, locale)}
                  </bdi>
                ) : (
                  notSet
                )}
              </Fact>
            ) : null}
            <Fact label={copy.siteArea}>
              {profile.siteArea !== null ? (
                <span className="tabular-nums">{formatArea(profile.siteArea, locale)}</span>
              ) : (
                notSet
              )}
            </Fact>
            <Fact label={copy.gfa}>
              {profile.gfa !== null ? <span className="tabular-nums">{formatArea(profile.gfa, locale)}</span> : notSet}
            </Fact>
          </dl>
        )}
        {message ? (
          <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
            {copy[message]}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

function AreaField({
  id,
  label,
  value,
  invalid,
  invalidText,
  hint,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  invalid: boolean;
  invalidText: string;
  hint: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={field}
        dir="ltr"
        inputMode="decimal"
        value={value}
        placeholder={hint}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        disabled={disabled}
      />
      {invalid ? (
        <p id={`${id}-error`} className="text-destructive text-xs" role="alert">
          {invalidText}
        </p>
      ) : null}
    </div>
  );
}

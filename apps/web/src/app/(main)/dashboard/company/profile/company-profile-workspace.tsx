"use client";

import { useRef, useState } from "react";

import {
  type LetterheadBandParties as Band,
  FormLetterheadFooter,
  type Letterhead,
  LetterheadBand,
  type LogoPosition,
  type SecondLogo,
} from "@/components/print/letterhead";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CompanyProfileCopy } from "@/lib/i18n/company-profile-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

export type CompanyProfile = Letterhead & { company_types: string[]; record_version: number; can_edit: boolean };

const TEXT_FIELDS = ["name_en", "name_ar", "address", "phone", "email", "website"] as const;
type TextField = (typeof TEXT_FIELDS)[number];
const LIMITS: Record<TextField, number> = {
  name_en: 160,
  name_ar: 160,
  address: 300,
  phone: 80,
  email: 160,
  website: 160,
};
const LABELS: Record<TextField, keyof CompanyProfileCopy> = {
  name_en: "nameEn",
  name_ar: "nameAr",
  address: "address",
  phone: "phone",
  email: "email",
  website: "website",
};
/** Arabic name reads right to left; English name and contact lines keep their natural left-to-right order. */
const DIRECTIONS: Record<TextField, "rtl" | "ltr" | "auto"> = {
  name_en: "ltr",
  name_ar: "rtl",
  address: "auto",
  phone: "ltr",
  email: "ltr",
  website: "ltr",
};
const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-70";

type PositionChoice = LogoPosition | "standard";
const POSITIONS: { value: PositionChoice; label: keyof CompanyProfileCopy }[] = [
  { value: "standard", label: "positionStandard" },
  { value: "left", label: "positionLeft" },
  { value: "center", label: "positionCenter" },
  { value: "right", label: "positionRight" },
];
const SECONDS: { value: SecondLogo; label: keyof CompanyProfileCopy; type: string | null }[] = [
  { value: "none", label: "secondNone", type: null },
  { value: "owner", label: "secondOwner", type: "Owner" },
  { value: "consultant", label: "secondConsultant", type: "Consultant" },
  { value: "contractor", label: "secondContractor", type: "Contractor" },
];

type Outcome = { ok: true; data: CompanyProfile } | { ok: false; status: number; code: string };

async function send(path: string, init: RequestInit): Promise<Outcome> {
  const csrf = csrfToken();
  if (!csrf) return { ok: false, status: 403, code: "CSRF" };
  try {
    const response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: { ...(init.headers ?? {}), "X-CSRF-Token": csrf },
    });
    const body = (await response.json().catch(() => ({}))) as { data?: CompanyProfile; code?: string; status?: string };
    if (response.ok && body.data) return { ok: true, data: body.data };
    return { ok: false, status: response.status, code: body.code ?? body.status ?? "FAILED" };
  } catch {
    return { ok: false, status: 0, code: "NETWORK" };
  }
}

export function CompanyProfileWorkspace({
  locale,
  copy,
  initial,
}: {
  locale: DashboardLocale;
  copy: CompanyProfileCopy;
  initial: CompanyProfile;
}) {
  const [profile, setProfile] = useState(initial);
  const [draft, setDraft] = useState<Record<TextField, string>>(
    () => Object.fromEntries(TEXT_FIELDS.map((key) => [key, initial[key] ?? ""])) as Record<TextField, string>,
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const editable = profile.can_edit;
  const [position, setPosition] = useState<PositionChoice>(initial.logo_position ?? "standard");
  const [second, setSecond] = useState<SecondLogo>(initial.second_logo ?? "none");
  // A company does not pick its own kind as "the other side".
  const secondChoices = SECONDS.filter(
    (choice) => choice.type === null || !profile.company_types.includes(choice.type),
  );

  async function refresh() {
    const response = await fetch("/api/company/profile", { credentials: "same-origin", cache: "no-store" }).catch(
      () => null,
    );
    const body = (await response?.json().catch(() => null)) as { data?: CompanyProfile } | null;
    if (body?.data) {
      setProfile(body.data);
      setDraft(
        Object.fromEntries(TEXT_FIELDS.map((key) => [key, body.data?.[key] ?? ""])) as Record<TextField, string>,
      );
    }
  }

  async function finish(result: Outcome, okText: string, badRequestText = copy.failed) {
    setPending(false);
    if (result.ok) {
      setProfile(result.data);
      setPosition(result.data.logo_position ?? "standard");
      setSecond(result.data.second_logo ?? "none");
      setDraft(
        Object.fromEntries(TEXT_FIELDS.map((key) => [key, result.data[key] ?? ""])) as Record<TextField, string>,
      );
      setMessage({ kind: "ok", text: okText });
      return;
    }
    if (result.status === 409) {
      await refresh();
      setMessage({ kind: "error", text: copy.conflict });
    } else if (result.status === 401) setMessage({ kind: "error", text: copy.sessionExpired });
    else if (result.status === 403) setMessage({ kind: "error", text: copy.denied });
    else if (result.status === 422) setMessage({ kind: "error", text: badRequestText });
    else setMessage({ kind: "error", text: copy.failed });
  }

  async function saveDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !editable) return;
    const changes: Partial<Record<TextField, string | null>> = {};
    for (const key of TEXT_FIELDS) {
      const next = draft[key].trim();
      if (next !== (profile[key] ?? "")) changes[key] = next === "" ? null : next;
    }
    if (Object.keys(changes).length === 0) {
      setMessage({ kind: "ok", text: copy.saved });
      return;
    }
    setPending(true);
    setMessage(null);
    const result = await send("/api/company/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ record_version: profile.record_version, profile: changes }),
    });
    await finish(result, copy.saved);
  }

  async function saveLayout() {
    if (pending || !editable) return;
    setPending(true);
    setMessage(null);
    const result = await send("/api/company/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        record_version: profile.record_version,
        profile: {
          logo_position: position === "standard" ? null : position,
          second_logo: position === "standard" || position === "center" || second === "none" ? null : second,
        },
      }),
    });
    await finish(result, copy.layoutSaved);
  }

  async function uploadLogo(file: File) {
    if (pending || !editable) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 524288) {
      setMessage({ kind: "error", text: copy.badLogo });
      return;
    }
    const form = new FormData();
    form.set("logo", file, file.name);
    form.set("record_version", String(profile.record_version));
    setPending(true);
    setMessage(null);
    await finish(await send("/api/company/profile/logo", { method: "POST", body: form }), copy.logoSaved, copy.badLogo);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function removeLogo() {
    if (pending || !editable) return;
    setPending(true);
    setMessage(null);
    const result = await send("/api/company/profile/logo/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ record_version: profile.record_version }),
    });
    await finish(result, copy.logoRemoved);
  }

  const preview: Letterhead = {
    ...profile,
    ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, draft[key].trim() || null])),
  };

  // The preview shows the chosen layout, with a stand-in for the other company's logo.
  const other: Letterhead = {
    company_id: "other",
    company_label: copy.otherCompany,
    name_en: copy.otherCompany,
    name_ar: copy.otherCompany,
    address: null,
    phone: null,
    email: null,
    website: null,
    logo: null,
  };
  const showSecond = position !== "standard" && position !== "center" && second !== "none";
  const previewBands: Record<PositionChoice, Band> = {
    standard: { left: preview, center: null, right: other },
    center: { left: null, center: preview, right: null },
    left: { left: preview, center: null, right: showSecond ? other : null },
    right: { left: showSecond ? other : null, center: null, right: preview },
  };
  const previewBand = previewBands[position];

  return (
    <div className="grid gap-6">
      {message ? (
        <p
          className="rounded-md border px-3 py-2 text-sm"
          role={message.kind === "ok" ? "status" : "alert"}
          aria-live="polite"
        >
          {message.text}
        </p>
      ) : null}
      {!editable ? <p className="text-muted-foreground text-sm">{copy.readOnly}</p> : null}

      <Card>
        <CardHeader>
          <CardTitle>{copy.previewTitle}</CardTitle>
          <CardDescription>{copy.previewHint}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="form-paper-preview" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
            <LetterheadBand band={previewBand} locale={locale} />
            <div className="form-preview-body" />
            <FormLetterheadFooter party={preview} locale={locale} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.logoTitle}</CardTitle>
          <CardDescription>{copy.logoHint}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <div className="flex h-20 w-48 items-center justify-center rounded-md border bg-white p-2">
            {preview.logo ? (
              // biome-ignore lint/performance/noImgElement: data: URL preview of the uploaded logo.
              <img src={preview.logo} alt={copy.logoTitle} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-muted-foreground text-xs">{copy.noLogo}</span>
            )}
          </div>
          {editable ? (
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                id="company-logo-input"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadLogo(file);
                }}
              />
              <Button type="button" disabled={pending} onClick={() => fileInput.current?.click()}>
                {profile.logo ? copy.replaceLogo : copy.chooseLogo}
              </Button>
              {profile.logo ? (
                <Button type="button" variant="outline" disabled={pending} onClick={() => void removeLogo()}>
                  {copy.removeLogo}
                </Button>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.layoutTitle}</CardTitle>
          <CardDescription>{copy.layoutHint}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <fieldset className="grid gap-2" disabled={!editable || pending}>
            <legend className="mb-1 text-sm font-medium">{copy.positionLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {POSITIONS.map((choice) => (
                <label
                  key={choice.value}
                  className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                >
                  <input
                    type="radio"
                    name="logo-position"
                    value={choice.value}
                    checked={position === choice.value}
                    onChange={() => setPosition(choice.value)}
                  />
                  {copy[choice.label]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset
            className="grid gap-2"
            disabled={!editable || pending || position === "standard" || position === "center"}
          >
            <legend className="mb-1 text-sm font-medium">{copy.secondLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {secondChoices.map((choice) => (
                <label
                  key={choice.value}
                  className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:disabled]:opacity-60"
                >
                  <input
                    type="radio"
                    name="second-logo"
                    value={choice.value}
                    checked={second === choice.value}
                    onChange={() => setSecond(choice.value)}
                  />
                  {copy[choice.label]}
                </label>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">
              {position === "center" ? copy.secondCenterNote : copy.secondContractNote}
            </p>
          </fieldset>
          {editable ? (
            <div>
              <Button type="button" disabled={pending} onClick={() => void saveLayout()}>
                {pending ? copy.saving : copy.saveLayout}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.detailsTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={saveDetails}>
            {TEXT_FIELDS.map((key) => (
              <label key={key} className={`grid gap-1 text-sm ${key === "address" ? "md:col-span-2" : ""}`}>
                <span className="font-medium">{copy[LABELS[key]]}</span>
                <input
                  className={fieldClass}
                  value={draft[key]}
                  maxLength={LIMITS[key]}
                  disabled={!editable || pending}
                  dir={DIRECTIONS[key]}
                  type={key === "email" ? "email" : "text"}
                  onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
                />
              </label>
            ))}
            {editable ? (
              <div className="md:col-span-2">
                <Button type="submit" disabled={pending}>
                  {pending ? copy.saving : copy.save}
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

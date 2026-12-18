"use client";

import { type FormEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { CompanySetupCopy } from "@/lib/i18n/company-setup-copy";
import { csrfToken } from "@/lib/onboarding-client";
import { markTenderHint } from "@/navigation/sidebar/tender-hint";

export type CompanySetupProfile = {
  record_version: number;
  company_label: string | null;
  name_en: string | null;
  name_ar: string | null;
  phone: string | null;
  address: string | null;
  logo: string | null;
};

type Outcome = { ok: true; data: CompanySetupProfile } | { ok: false; status: number; code: string };

async function send(path: string, init: RequestInit): Promise<Outcome> {
  const csrf = csrfToken();
  if (!csrf) return { ok: false, status: 403, code: "CSRF" };
  try {
    const response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: { ...(init.headers ?? {}), "X-CSRF-Token": csrf },
    });
    const body = (await response.json().catch(() => ({}))) as {
      data?: CompanySetupProfile;
      code?: string;
      status?: string;
    };
    if (response.ok && body.data) return { ok: true, data: body.data };
    return { ok: false, status: response.status, code: body.code ?? body.status ?? "FAILED" };
  } catch {
    return { ok: false, status: 0, code: "NETWORK" };
  }
}

const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

/** Spec 362: company names, phone, address and an optional logo, saved once before the dashboard opens. */
export function CompanySetupForm({
  accountId,
  copy,
  initial,
}: {
  accountId: string;
  copy: CompanySetupCopy;
  initial: CompanySetupProfile;
}) {
  const [version, setVersion] = useState(initial.record_version);
  const [logo, setLogo] = useState(initial.logo);
  const [nameEn, setNameEn] = useState(initial.name_en ?? initial.company_label ?? "");
  const [nameAr, setNameAr] = useState(initial.name_ar ?? "");
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [address, setAddress] = useState(initial.address ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function reload() {
    const response = await fetch("/api/company/profile", { credentials: "same-origin", cache: "no-store" }).catch(
      () => null,
    );
    const body = (await response?.json().catch(() => null)) as { data?: CompanySetupProfile } | null;
    if (body?.data) {
      setVersion(body.data.record_version);
      setLogo(body.data.logo);
    }
  }

  async function fail(result: Extract<Outcome, { ok: false }>, badRequest: string) {
    if (result.status === 409 && result.code === "ALREADY_DONE") {
      window.location.assign("/dashboard");
      return;
    }
    if (result.status === 409) {
      await reload();
      setError(copy.conflict);
    } else setError(result.status === 422 ? badRequest : copy.failed);
  }

  async function uploadLogo(file: File) {
    if (pending) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 524288) {
      setError(copy.badLogo);
      return;
    }
    const form = new FormData();
    form.set("logo", file, file.name);
    form.set("record_version", String(version));
    setPending(true);
    setError(null);
    const result = await send("/api/company/profile/logo", { method: "POST", body: form });
    setPending(false);
    if (fileInput.current) fileInput.current.value = "";
    if (result.ok) {
      setVersion(result.data.record_version);
      setLogo(result.data.logo);
    } else await fail(result, copy.badLogo);
  }

  async function removeLogo() {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await send("/api/company/profile/logo/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ record_version: version }),
    });
    setPending(false);
    if (result.ok) {
      setVersion(result.data.record_version);
      setLogo(result.data.logo);
    } else await fail(result, copy.failed);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (nameEn.trim() === "" && nameAr.trim() === "") {
      setError(copy.nameRequired);
      return;
    }
    const text = (value: string) => (value.trim() === "" ? null : value.trim());
    setPending(true);
    setError(null);
    const result = await send("/api/company-setup/finish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        record_version: version,
        name_en: text(nameEn),
        name_ar: text(nameAr),
        phone: text(phone),
        address: text(address),
      }),
    });
    if (result.ok) {
      // Owner request 18 Dec 2026: Browse Tenders is highlighted once, until the contractor opens a tender page.
      markTenderHint(accountId);
      window.location.assign("/dashboard");
      return;
    }
    setPending(false);
    await fail(result, result.code === "NAME_REQUIRED" ? copy.nameRequired : copy.failed);
  }

  return (
    <form aria-busy={pending} className="space-y-4" onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{copy.nameEn}</span>
          <input
            className={fieldClass}
            dir="ltr"
            maxLength={160}
            value={nameEn}
            onChange={(event) => setNameEn(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{copy.nameAr}</span>
          <input
            className={fieldClass}
            dir="rtl"
            maxLength={160}
            value={nameAr}
            onChange={(event) => setNameAr(event.target.value)}
          />
        </label>
      </div>
      <p className="text-muted-foreground -mt-2 text-xs">{copy.nameHint}</p>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{copy.phone}</span>
        <input
          className={fieldClass}
          dir="ltr"
          maxLength={80}
          type="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">{copy.address}</span>
        <input
          className={fieldClass}
          dir="auto"
          maxLength={300}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </label>

      <div className="grid gap-2 text-sm">
        <span className="font-medium">{copy.logo}</span>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-16 w-40 items-center justify-center rounded-md border bg-white p-2">
            {logo ? (
              // biome-ignore lint/performance/noImgElement: data: URL preview of the uploaded logo.
              <img src={logo} alt={copy.logo} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-muted-foreground text-xs">{copy.noLogo}</span>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            id="company-setup-logo"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadLogo(file);
            }}
          />
          <Button type="button" variant="outline" disabled={pending} onClick={() => fileInput.current?.click()}>
            {logo ? copy.replaceLogo : copy.chooseLogo}
          </Button>
          {logo ? (
            <Button type="button" variant="ghost" disabled={pending} onClick={() => void removeLogo()}>
              {copy.removeLogo}
            </Button>
          ) : null}
        </div>
        <p className="text-muted-foreground text-xs">{copy.logoHint}</p>
      </div>

      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <Button disabled={pending} type="submit">
        {pending ? copy.saving : copy.submit}
      </Button>
    </form>
  );
}

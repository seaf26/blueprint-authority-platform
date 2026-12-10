"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { type DashboardLocaleCopy, interpolate } from "@/lib/i18n/dashboard-locale";
import type { TenderCriteriaVersionList, TenderSetupWorkField } from "@/server/auth/dashboard-data.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Status = { kind: "idle" } | { kind: "message"; text: string; error?: boolean };

function csrfToken(): string | null {
  const entry = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function commandId(): string {
  return `tender-setup-${crypto.randomUUID()}`;
}

type Copy = DashboardLocaleCopy<(typeof dashboardMessages)["en"]["workspace"]["tenderSetup"]>;

function responseMessage(status: number, copy: Copy["errors"]): string {
  if (status === 401) return copy.sessionExpired;
  if (status === 403) return copy.permissionMissing;
  if (status === 404) return copy.recordUnavailable;
  if (status === 409) return copy.conflict;
  if (status === 422) return copy.rejectedValues;
  return copy.requestFailed;
}

type Props = { initialWorkFields: TenderSetupWorkField[]; locale: "en" | "ar"; copy: Copy };

export function TenderSetupWorkspace({ initialWorkFields, locale, copy }: Props) {
  const router = useRouter();
  const [workFields, setWorkFields] = useState(initialWorkFields);
  const [projectId, setProjectId] = useState("");
  const [selectedWorkFieldId, setSelectedWorkFieldId] = useState("");
  const [criteria, setCriteria] = useState<TenderCriteriaVersionList | null>(null);
  const [criteriaDocument, setCriteriaDocument] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, setPending] = useState(false);
  const retryCommands = useRef(new Map<string, string>());

  async function refreshCatalog() {
    const response = await fetch("/api/tender-setup/work-fields", { cache: "no-store" });
    if (response.status === 401) {
      setWorkFields([]);
      setCriteria(null);
      router.push("/auth/v2/login");
      return;
    }
    if (!response.ok) {
      if (response.status === 403) {
        setWorkFields([]);
        setCriteria(null);
      }
      setStatus({ kind: "message", text: responseMessage(response.status, copy.errors), error: true });
      return;
    }
    const body = await response.json();
    if (body?.status !== "ready" || !Array.isArray(body.workFields)) {
      setStatus({ kind: "message", text: copy.errors.catalogUnreadable, error: true });
      return;
    }
    setWorkFields(body.workFields as TenderSetupWorkField[]);
    router.refresh();
  }

  async function submitCommand(route: string, method: "POST" | "PATCH" | "PUT", payload: Record<string, unknown>) {
    const csrf = csrfToken();
    if (!csrf) {
      setStatus({ kind: "message", text: copy.errors.refreshBeforeChange, error: true });
      return false;
    }
    const fingerprint = `${method}:${route}:${JSON.stringify(payload)}`;
    const existing = retryCommands.current.get(fingerprint);
    const id = existing ?? commandId();
    retryCommands.current.set(fingerprint, id);
    setPending(true);
    try {
      const response = await fetch(route, {
        method,
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "Idempotency-Key": id,
          "X-CSRF-Token": csrf,
        },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.status !== "saved") {
        if (response.status === 401) {
          setWorkFields([]);
          setCriteria(null);
          router.push("/auth/v2/login");
        } else if (response.status === 403) {
          setWorkFields([]);
          setCriteria(null);
        }
        setStatus({ kind: "message", text: responseMessage(response.status, copy.errors), error: true });
        return false;
      }
      retryCommands.current.delete(fingerprint);
      setStatus({ kind: "message", text: copy.errors.saved });
      return true;
    } catch {
      setStatus({
        kind: "message",
        text: copy.errors.interrupted,
        error: true,
      });
      return false;
    } finally {
      setPending(false);
    }
  }

  async function loadCriteria() {
    if (!UUID.test(projectId) || !UUID.test(selectedWorkFieldId)) {
      setStatus({ kind: "message", text: copy.errors.validProjectAndField, error: true });
      return;
    }
    setPending(true);
    try {
      const route = `/api/tender-setup/projects/${encodeURIComponent(projectId)}/work-fields/${encodeURIComponent(selectedWorkFieldId)}/criteria-versions`;
      const response = await fetch(route, { cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.status !== "ready") {
        setCriteria(null);
        if (response.status === 401) router.push("/auth/v2/login");
        setStatus({ kind: "message", text: responseMessage(response.status, copy.errors), error: true });
        return;
      }
      setCriteria(body as TenderCriteriaVersionList);
      setStatus({ kind: "idle" });
    } catch {
      setCriteria(null);
      setStatus({ kind: "message", text: copy.errors.historyLoadFailed, error: true });
    } finally {
      setPending(false);
    }
  }

  async function createCriteria() {
    if (!criteria || criteria.projectId !== projectId || criteria.workFieldId !== selectedWorkFieldId) {
      setStatus({
        kind: "message",
        text: copy.errors.loadBeforeAdding,
        error: true,
      });
      return;
    }
    let document: unknown;
    try {
      document = JSON.parse(criteriaDocument);
    } catch {
      setStatus({ kind: "message", text: copy.errors.validJson, error: true });
      return;
    }
    if (!document || typeof document !== "object" || Array.isArray(document) || Object.keys(document).length === 0) {
      setStatus({ kind: "message", text: copy.errors.nonEmptyJson, error: true });
      return;
    }
    const route = `/api/tender-setup/projects/${encodeURIComponent(projectId)}/work-fields/${encodeURIComponent(selectedWorkFieldId)}/criteria-versions`;
    if (await submitCommand(route, "POST", { standard_document: document as Record<string, unknown> })) {
      setCriteriaDocument("");
      await loadCriteria();
    }
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader locale={locale} title={copy.title} description={copy.description} />

      {status.kind === "message" ? (
        <p role="status" className={status.error ? "text-destructive text-sm" : "text-muted-foreground text-sm"}>
          {status.text}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{copy.workFields}</CardTitle>
          <CardDescription>{copy.workFieldsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <form
            className="grid gap-3 rounded-md border p-4 md:grid-cols-[1fr_2fr_auto] md:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const code = String(values.get("code") ?? "").trim();
              const label = String(values.get("label") ?? "").trim();
              if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(code) || !label) {
                setStatus({
                  kind: "message",
                  text: copy.codeAndNameRequired,
                  error: true,
                });
                return;
              }
              void submitCommand("/api/tender-setup/work-fields", "POST", { code, label }).then(async (saved) => {
                if (saved) {
                  form.reset();
                  await refreshCatalog();
                }
              });
            }}
          >
            <label className="grid gap-1 text-sm" htmlFor="work-field-code">
              {copy.code}
              <Input id="work-field-code" name="code" dir="ltr" maxLength={64} required />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="work-field-label">
              {copy.name}
              <Input id="work-field-label" name="label" dir="auto" maxLength={160} required />
            </label>
            <Button type="submit" disabled={pending}>
              {copy.addWorkField}
            </Button>
          </form>
          {workFields.length === 0 ? <p className="text-muted-foreground text-sm">{copy.noWorkFields}</p> : null}
          <div className="grid gap-3">
            {workFields.map((field) => (
              <form
                key={field.id}
                className="grid gap-3 rounded-md border p-4 md:grid-cols-[1fr_2fr_auto_auto] md:items-end"
                onSubmit={(event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  const code = String(values.get("code") ?? "").trim();
                  const label = String(values.get("label") ?? "").trim();
                  const active = values.get("active") === "on";
                  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(code) || !label) {
                    setStatus({
                      kind: "message",
                      text: copy.codeAndNameRequired,
                      error: true,
                    });
                    return;
                  }
                  void submitCommand(`/api/tender-setup/work-fields/${encodeURIComponent(field.id)}`, "PATCH", {
                    code,
                    label,
                    active,
                  }).then(async (saved) => {
                    if (saved) await refreshCatalog();
                  });
                }}
              >
                <label className="grid gap-1 text-sm" htmlFor={`code-${field.id}`}>
                  {copy.code}
                  <Input
                    id={`code-${field.id}`}
                    name="code"
                    dir="ltr"
                    defaultValue={field.code}
                    maxLength={64}
                    required
                  />
                </label>
                <label className="grid gap-1 text-sm" htmlFor={`label-${field.id}`}>
                  {copy.name}
                  <Input
                    id={`label-${field.id}`}
                    name="label"
                    dir="auto"
                    defaultValue={field.label}
                    maxLength={160}
                    required
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    aria-label={`${copy.active} ${field.label}`}
                    type="checkbox"
                    name="active"
                    defaultChecked={field.active}
                  />{" "}
                  {copy.active}
                </label>
                <Button type="submit" variant="outline" disabled={pending}>
                  {copy.save}
                </Button>
              </form>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.projectQualificationRules}</CardTitle>
          <CardDescription>{copy.qualificationDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
            <label className="grid gap-1 text-sm" htmlFor="criteria-project-id">
              {copy.projectId}
              <Input
                id="criteria-project-id"
                dir="ltr"
                value={projectId}
                onChange={(event) => {
                  setProjectId(event.target.value.trim());
                  setCriteria(null);
                }}
                placeholder={copy.projectIdPlaceholder}
              />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="criteria-work-field">
              {copy.workField}
              <select
                id="criteria-work-field"
                className="border-input bg-background h-9 rounded-md border px-3 text-sm"
                value={selectedWorkFieldId}
                onChange={(event) => {
                  setSelectedWorkFieldId(event.target.value);
                  setCriteria(null);
                }}
              >
                <option value="">{copy.chooseWorkField}</option>
                {workFields
                  .filter((field) => field.active)
                  .map((field) => (
                    <option key={field.id} value={field.id} dir="auto">
                      {field.label}
                    </option>
                  ))}
              </select>
            </label>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void loadCriteria()}>
              {copy.loadHistory}
            </Button>
          </div>
          {criteria ? (
            <>
              <div className="grid gap-3">
                <h3 className="text-sm font-medium">{copy.criteriaVersions}</h3>
                {criteria.versions.length === 0 ? (
                  <p className="text-muted-foreground text-sm">{copy.noCriteriaVersions}</p>
                ) : (
                  criteria.versions.map((version) => (
                    <div
                      key={`${version.id}-${version.version}`}
                      className="grid gap-3 rounded-md border p-4 md:grid-cols-[1fr_auto] md:items-start"
                    >
                      <div className="grid gap-2">
                        <p className="text-sm font-medium">
                          {interpolate(copy.version, {
                            version: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(version.version),
                          })}
                          {version.active ? copy.activeVersion : ""}
                        </p>
                        <pre dir="ltr" className="bg-muted max-h-56 overflow-auto rounded p-3 text-xs">
                          {JSON.stringify(version.standardDocument, null, 2)}
                        </pre>
                      </div>
                      {!version.active ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={pending}
                          onClick={async () => {
                            const route = `/api/tender-setup/projects/${encodeURIComponent(projectId)}/work-fields/${encodeURIComponent(selectedWorkFieldId)}/criteria-active-version`;
                            if (
                              await submitCommand(route, "PUT", {
                                criteria_id: version.id,
                                criteria_version: version.version,
                              })
                            )
                              await loadCriteria();
                          }}
                        >
                          {copy.makeActive}
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
              <div className="grid gap-3 rounded-md border p-4">
                <label className="grid gap-1 text-sm" htmlFor="criteria-json">
                  {copy.newCriteriaVersion}
                  <Textarea
                    id="criteria-json"
                    dir="ltr"
                    value={criteriaDocument}
                    onChange={(event) => setCriteriaDocument(event.target.value)}
                    rows={8}
                    placeholder={copy.criteriaPlaceholder}
                  />
                </label>
                <p className="text-muted-foreground text-xs">{copy.criteriaVersionDescription}</p>
                <div>
                  <Button
                    type="button"
                    disabled={pending || criteriaDocument.trim().length === 0}
                    onClick={() => void createCriteria()}
                  >
                    {copy.createCriteriaVersion}
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

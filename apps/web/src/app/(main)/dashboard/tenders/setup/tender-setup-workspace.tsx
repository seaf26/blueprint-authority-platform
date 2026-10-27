"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

function responseMessage(status: number): string {
  if (status === 401) return "Your session expired. Sign in again.";
  if (status === 403) return "Your Platform Tender setup permission is missing or no longer active.";
  if (status === 404) return "That record is not available for the selected Project and Work Field.";
  if (status === 409) return "The command conflicted with a newer change. Refresh and try again.";
  if (status === 422) return "The API rejected the supplied values. Check the fields and try again.";
  return "The setup request could not be completed. Refresh and try again.";
}

type Props = { initialWorkFields: TenderSetupWorkField[] };

export function TenderSetupWorkspace({ initialWorkFields }: Props) {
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
      setStatus({ kind: "message", text: responseMessage(response.status), error: true });
      return;
    }
    const body = await response.json();
    if (body?.status !== "ready" || !Array.isArray(body.workFields)) {
      setStatus({ kind: "message", text: "The live catalog response could not be read.", error: true });
      return;
    }
    setWorkFields(body.workFields as TenderSetupWorkField[]);
    router.refresh();
  }

  async function submitCommand(route: string, method: "POST" | "PATCH" | "PUT", payload: Record<string, unknown>) {
    const csrf = csrfToken();
    if (!csrf) {
      setStatus({ kind: "message", text: "Refresh the page before changing Tender setup.", error: true });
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
        setStatus({ kind: "message", text: responseMessage(response.status), error: true });
        return false;
      }
      retryCommands.current.delete(fingerprint);
      setStatus({ kind: "message", text: "Saved." });
      return true;
    } catch {
      setStatus({
        kind: "message",
        text: "The connection was interrupted. Retry the same change safely.",
        error: true,
      });
      return false;
    } finally {
      setPending(false);
    }
  }

  async function loadCriteria() {
    if (!UUID.test(projectId) || !UUID.test(selectedWorkFieldId)) {
      setStatus({ kind: "message", text: "Enter a valid Project ID and choose a Work Field.", error: true });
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
        setStatus({ kind: "message", text: responseMessage(response.status), error: true });
        return;
      }
      setCriteria(body as TenderCriteriaVersionList);
      setStatus({ kind: "idle" });
    } catch {
      setCriteria(null);
      setStatus({ kind: "message", text: "Criteria history could not be loaded. Refresh and try again.", error: true });
    } finally {
      setPending(false);
    }
  }

  async function createCriteria() {
    if (!criteria || criteria.projectId !== projectId || criteria.workFieldId !== selectedWorkFieldId) {
      setStatus({
        kind: "message",
        text: "Load the exact Project and Work Field history before adding a version.",
        error: true,
      });
      return;
    }
    let document: unknown;
    try {
      document = JSON.parse(criteriaDocument);
    } catch {
      setStatus({ kind: "message", text: "Enter a valid JSON object supplied by your organization.", error: true });
      return;
    }
    if (!document || typeof document !== "object" || Array.isArray(document) || Object.keys(document).length === 0) {
      setStatus({ kind: "message", text: "The criteria document must be a non-empty JSON object.", error: true });
      return;
    }
    const route = `/api/tender-setup/projects/${encodeURIComponent(projectId)}/work-fields/${encodeURIComponent(selectedWorkFieldId)}/criteria-versions`;
    if (await submitCommand(route, "POST", { standard_document: document as Record<string, unknown> })) {
      setCriteriaDocument("");
      await loadCriteria();
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tender setup</h1>
        <p className="text-muted-foreground text-sm">
          Manage the work-field list and the qualification rules attached to a specific project.
        </p>
      </div>

      {status.kind === "message" ? (
        <p role="status" className={status.error ? "text-destructive text-sm" : "text-muted-foreground text-sm"}>
          {status.text}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Work Fields</CardTitle>
          <CardDescription>
            These labels identify the types of work used when setting up Tenders. Retired entries stay visible for
            historical records.
          </CardDescription>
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
                  text: "Use a lowercase code with letters, numbers or hyphens, plus a name.",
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
              Code
              <Input id="work-field-code" name="code" maxLength={64} required />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="work-field-label">
              Name
              <Input id="work-field-label" name="label" maxLength={160} required />
            </label>
            <Button type="submit" disabled={pending}>
              Add Work Field
            </Button>
          </form>
          {workFields.length === 0 ? (
            <p className="text-muted-foreground text-sm">No Work Fields have been configured.</p>
          ) : null}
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
                      text: "Use a lowercase code with letters, numbers or hyphens, plus a name.",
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
                  Code
                  <Input id={`code-${field.id}`} name="code" defaultValue={field.code} maxLength={64} required />
                </label>
                <label className="grid gap-1 text-sm" htmlFor={`label-${field.id}`}>
                  Name
                  <Input id={`label-${field.id}`} name="label" defaultValue={field.label} maxLength={160} required />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    aria-label={`Active ${field.label}`}
                    type="checkbox"
                    name="active"
                    defaultChecked={field.active}
                  />{" "}
                  Active
                </label>
                <Button type="submit" variant="outline" disabled={pending}>
                  Save
                </Button>
              </form>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Project qualification rules</CardTitle>
          <CardDescription>
            Enter the Project ID and select a Work Field to review its exact criteria history. Supply the approved
            criteria as JSON; Blueprint Authority does not invent scores or pass thresholds.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
            <label className="grid gap-1 text-sm" htmlFor="criteria-project-id">
              Project ID
              <Input
                id="criteria-project-id"
                value={projectId}
                onChange={(event) => {
                  setProjectId(event.target.value.trim());
                  setCriteria(null);
                }}
                placeholder="Project UUID"
              />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="criteria-work-field">
              Work Field
              <select
                id="criteria-work-field"
                className="border-input bg-background h-9 rounded-md border px-3 text-sm"
                value={selectedWorkFieldId}
                onChange={(event) => {
                  setSelectedWorkFieldId(event.target.value);
                  setCriteria(null);
                }}
              >
                <option value="">Choose a Work Field</option>
                {workFields
                  .filter((field) => field.active)
                  .map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.label}
                    </option>
                  ))}
              </select>
            </label>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void loadCriteria()}>
              Load history
            </Button>
          </div>
          {criteria ? (
            <>
              <div className="grid gap-3">
                <h3 className="text-sm font-medium">Criteria versions</h3>
                {criteria.versions.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    No criteria version exists for this exact Project and Work Field.
                  </p>
                ) : (
                  criteria.versions.map((version) => (
                    <div
                      key={`${version.id}-${version.version}`}
                      className="grid gap-3 rounded-md border p-4 md:grid-cols-[1fr_auto] md:items-start"
                    >
                      <div className="grid gap-2">
                        <p className="text-sm font-medium">
                          Version {version.version}
                          {version.active ? " · Active" : ""}
                        </p>
                        <pre className="bg-muted max-h-56 overflow-auto rounded p-3 text-xs">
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
                          Make active
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
              <div className="grid gap-3 rounded-md border p-4">
                <label className="grid gap-1 text-sm" htmlFor="criteria-json">
                  New approved criteria version (JSON)
                  <Textarea
                    id="criteria-json"
                    value={criteriaDocument}
                    onChange={(event) => setCriteriaDocument(event.target.value)}
                    rows={8}
                    placeholder="Paste the approved criteria document"
                  />
                </label>
                <p className="text-muted-foreground text-xs">
                  A new version is saved as supplied and does not become active until explicitly selected.
                </p>
                <div>
                  <Button
                    type="button"
                    disabled={pending || criteriaDocument.trim().length === 0}
                    onClick={() => void createCriteria()}
                  >
                    Create criteria version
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

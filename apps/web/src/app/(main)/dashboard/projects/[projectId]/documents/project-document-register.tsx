"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Document = {
  id: string;
  kind: "boq" | "conditions" | "specifications";
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
  filename: string;
  mediaType: string;
};
const KINDS = [
  { value: "boq", label: "Bill of Quantities (BOQ)" },
  { value: "conditions", label: "Conditions" },
  { value: "specifications", label: "Specifications" },
] as const;
function csrf() {
  const part = document.cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("blueprint-csrf="));
  if (!part) return null;
  try {
    return decodeURIComponent(part.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function ProjectDocumentRegister({ projectId, documents }: { projectId: string; documents: Document[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = csrf();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!token || !(file instanceof File) || file.size === 0) {
      setMessage(!token ? "Refresh the page to restore the secure session." : "Choose a document file.");
      return;
    }
    const kind = String(form.get("kind"));
    const title = String(form.get("title") || "").trim();
    const previous = documents.find((item) => item.kind === kind && item.title === title && item.isCurrent);
    const body = new FormData();
    body.set("commandId", crypto.randomUUID());
    body.set("documentId", previous?.id ?? crypto.randomUUID());
    body.set("kind", kind);
    body.set("title", title);
    body.set("expectedVersion", String(previous?.version ?? 0));
    body.set("file", file, file.name);
    const formElement = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/documents`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": token },
        body,
      });
      const result = await response.json();
      if (result.status === "uploaded") {
        setMessage(`Saved version ${result.version} for this project.`);
        formElement.reset();
        router.refresh();
      } else
        setMessage(
          result.status === "denied"
            ? "Your current account cannot upload Tender documents for this project."
            : "The upload was not saved. Check your access and try again.",
        );
    } catch {
      setMessage("The upload could not reach the server. Retry with the same file.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Add or replace a project document</CardTitle>
          <CardDescription>
            Each upload is saved as a new exact version. Older versions remain in the register.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
            <label className="grid gap-2 text-sm" htmlFor="document-kind">
              Document type
              <select id="document-kind" name="kind" className="bg-background h-10 rounded-md border px-3">
                <option value="boq">Bill of Quantities (BOQ)</option>
                <option value="conditions">Conditions</option>
                <option value="specifications">Specifications</option>
              </select>
            </label>
            <label className="grid gap-2 text-sm" htmlFor="document-title">
              Document title
              <Input id="document-title" name="title" required maxLength={255} />
            </label>
            <label className="grid gap-2 text-sm md:col-span-2" htmlFor="document-file">
              File
              <Input id="document-file" name="file" type="file" required />
            </label>
            <div className="flex items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save exact version"}
              </Button>
              <p role="status" className="text-muted-foreground text-sm">
                {message}
              </p>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Registered versions</CardTitle>
          <CardDescription>Only the current version of each document can be added to a new Tender.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">No project documents registered yet.</p>
          ) : (
            documents.map((document) => (
              <div
                key={`${document.id}:${document.version}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div>
                  <p className="font-medium">
                    {document.title}{" "}
                    <span className="text-muted-foreground">
                      · v{document.version}
                      {document.isCurrent ? " · Current" : " · Older version"}
                    </span>
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {KINDS.find((kind) => kind.value === document.kind)?.label} · {document.filename} ·{" "}
                    {document.mediaType}
                  </p>
                </div>
                <code className="text-xs">{document.fileVersionId}</code>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

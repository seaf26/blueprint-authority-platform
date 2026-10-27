"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MySealedTenderBid } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderBidActions({ tenderId, initialBid }: { tenderId: string; initialBid: MySealedTenderBid }) {
  const [technicalId, setTechnicalId] = useState(initialBid.technicalFileVersionId);
  const [financialId, setFinancialId] = useState(initialBid.financialEnvelopeId);
  const [receipt, setReceipt] = useState(initialBid.receipt);
  const [pendingEnvelope, setPendingEnvelope] = useState<"technical" | "financial" | null>(null);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [uncertainEnvelope, setUncertainEnvelope] = useState<"technical" | "financial" | null>(null);
  const [message, setMessage] = useState("");
  const uploadCommands = useRef<{ technical: string | null; financial: string | null }>({
    technical: null,
    financial: null,
  });
  const submitCommand = useRef<string | null>(null);

  async function upload(envelope: "technical" | "financial", event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    const csrf = csrfToken();
    if (!(file instanceof File) || file.size === 0) {
      setMessage("Choose a file for this envelope first.");
      return;
    }
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    uploadCommands.current[envelope] ??= crypto.randomUUID();
    const commandId = uploadCommands.current[envelope];
    const data = new FormData();
    data.set("envelope", envelope);
    data.set("file", file);
    setPendingEnvelope(envelope);
    setMessage("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/draft/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: data,
      });
      const result = await response.json();
      if (response.ok && result.status === "uploaded") {
        if (envelope === "technical") setTechnicalId(result.fileVersionId);
        else setFinancialId(result.financialEnvelopeId);
        uploadCommands.current[envelope] = null;
        setUncertainEnvelope(null);
        setMessage(
          envelope === "technical"
            ? `Technical file uploaded as exact version ${result.fileVersionId}.`
            : `Financial file encrypted and sealed as envelope ${result.financialEnvelopeId}.`,
        );
      } else if (response.status === 401) {
        setMessage("Your session expired. Sign in again to continue.");
      } else if (response.status === 409) {
        setMessage("This envelope already has a saved file version. Refresh to load the saved draft.");
      } else {
        setUncertainEnvelope(envelope);
        setMessage("The upload result is not confirmed. Refresh this page to check the saved draft.");
      }
    } catch {
      setUncertainEnvelope(envelope);
      setMessage("The upload result is not confirmed. Refresh this page to check the saved draft.");
    } finally {
      setPendingEnvelope(null);
    }
  }

  async function submit() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    if (!technicalId || !financialId || technicalId === financialId) {
      setMessage("Upload a separate technical file and financial file before submitting.");
      return;
    }
    submitCommand.current ??= crypto.randomUUID();
    setPendingSubmit(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": submitCommand.current },
        body: JSON.stringify({
          expected_concurrency_version: initialBid.packageRecordVersion,
          business_version: initialBid.packageBusinessVersion,
          technical_file_version_id: technicalId,
          financial_envelope_id: financialId,
        }),
      });
      const result = await response.json();
      if ((response.ok || response.status === 409) && result.status === "submitted") {
        setReceipt(result.receipt);
        submitCommand.current = null;
        setMessage("Sealed bid received. The receipt time is recorded by the server.");
      } else if (response.status === 401) {
        setMessage("Your session expired. Sign in again to continue.");
      } else if (result.status === "conflict") {
        setMessage("The bid may already have been received. Refresh this page to check its receipt.");
      } else if (response.status === 422) {
        setMessage("The bid was not accepted. Check the deadline, qualification, and addendum acknowledgements.");
      } else {
        setMessage("The bid could not be confirmed. Refresh this page before retrying.");
      }
    } catch {
      setMessage("The bid result is not confirmed. Refresh this page to check its receipt.");
    } finally {
      setPendingSubmit(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Submit your sealed bid</CardTitle>
        <CardDescription>
          Upload one private technical file and one private financial file, then submit before the deadline. You cannot
          replace an uploaded envelope.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {receipt ? (
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">Bid received</p>
            <p className="text-muted-foreground">
              Receipt: {receipt.recordId} · {new Date(receipt.serverReceivedAt).toLocaleString()}
            </p>
          </div>
        ) : (
          <>
            {(["technical", "financial"] as const).map((envelope) => {
              const fileVersionId = envelope === "technical" ? technicalId : financialId;
              return (
                <form
                  key={envelope}
                  onSubmit={(event) => upload(envelope, event)}
                  className="space-y-2 rounded-md border p-3"
                >
                  <div className="space-y-2">
                    <p className="text-sm font-medium">
                      {envelope === "technical" ? "Technical envelope" : "Financial envelope"}
                    </p>
                    {fileVersionId ? (
                      <span className="text-muted-foreground block text-xs font-normal break-all">
                        {envelope === "technical" ? "Saved file version" : "Sealed envelope"}: {fileVersionId}
                      </span>
                    ) : (
                      <>
                        <label htmlFor={`bid-${envelope}-file`} className="text-sm">
                          Choose file
                        </label>
                        <input
                          id={`bid-${envelope}-file`}
                          name="file"
                          type="file"
                          required
                          disabled={uncertainEnvelope === envelope || pendingEnvelope !== null}
                          className="block w-full text-sm"
                        />
                      </>
                    )}
                  </div>
                  {!fileVersionId && uncertainEnvelope !== envelope ? (
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      disabled={pendingEnvelope !== null || pendingSubmit}
                    >
                      {pendingEnvelope === envelope ? "Uploading…" : `Upload ${envelope} file`}
                    </Button>
                  ) : null}
                </form>
              );
            })}
            <Button
              type="button"
              onClick={submit}
              disabled={!technicalId || !financialId || pendingSubmit || pendingEnvelope !== null}
            >
              {pendingSubmit ? "Submitting…" : "Submit sealed bid"}
            </Button>
          </>
        )}
        {uncertainEnvelope ? (
          <Button type="button" variant="outline" onClick={() => window.location.reload()}>
            Refresh saved draft
          </Button>
        ) : null}
        {message ? (
          <p role="status" className="text-muted-foreground text-sm">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

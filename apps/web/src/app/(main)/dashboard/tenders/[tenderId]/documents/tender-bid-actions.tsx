"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import type { MySealedTenderBid } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

function formatDate(value: string, locale: DashboardLocale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function TenderBidActions({
  tenderId,
  initialBid,
  locale,
}: {
  tenderId: string;
  initialBid: MySealedTenderBid;
  locale: DashboardLocale;
}) {
  const copy = dashboardMessages[locale].sealedBid;
  const [technicalId, setTechnicalId] = useState(initialBid.technicalFileVersionId);
  const [financialId, setFinancialId] = useState(initialBid.financialEnvelopeId);
  const [receipt, setReceipt] = useState(initialBid.receipt);
  const [teamMembers, setTeamMembers] = useState<
    Array<{ memberId: string; name: string; role: string; cvFileVersionId: string | null; cvVersion: 1 }>
  >(initialBid.teamMembers.map((member) => ({ ...member })));
  const [teamUpload, setTeamUpload] = useState<string | null>(null);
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
      setMessage(copy.chooseEnvelopeFile);
      return;
    }
    if (!csrf) {
      setMessage(copy.restoreSession);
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
            ? interpolate(copy.technicalUploaded, { id: result.fileVersionId })
            : interpolate(copy.financialSealed, { id: result.financialEnvelopeId }),
        );
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 409) {
        setMessage(copy.savedEnvelope);
      } else {
        setUncertainEnvelope(envelope);
        setMessage(copy.uploadUnconfirmed);
      }
    } catch {
      setUncertainEnvelope(envelope);
      setMessage(copy.uploadUnconfirmed);
    } finally {
      setPendingEnvelope(null);
    }
  }

  async function submit() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    if (!technicalId || !financialId || technicalId === financialId) {
      setMessage(copy.separateFiles);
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
          team_members: teamMembers
            .filter((member) => member.cvFileVersionId)
            .map((member) => ({
              member_id: member.memberId,
              name: member.name,
              role: member.role,
              cv_file_version_id: member.cvFileVersionId,
              cv_version: member.cvVersion,
            })),
        }),
      });
      const result = await response.json();
      if ((response.ok || response.status === 409) && result.status === "submitted") {
        setReceipt(result.receipt);
        submitCommand.current = null;
        setMessage(copy.receivedConfirmation);
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (result.status === "conflict") {
        setMessage(copy.alreadyReceived);
      } else if (response.status === 422) {
        setMessage(copy.rejected);
      } else {
        setMessage(copy.submitUnconfirmed);
      }
    } catch {
      setMessage(copy.submitNetwork);
    } finally {
      setPendingSubmit(false);
    }
  }

  function addTeamMember() {
    setTeamMembers((members) => [
      ...members,
      { memberId: crypto.randomUUID(), name: "", role: "", cvFileVersionId: null, cvVersion: 1 },
    ]);
  }

  async function uploadTeamCv(memberId: string, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("team-cv");
    const member = teamMembers.find((item) => item.memberId === memberId);
    const csrf = csrfToken();
    if (!(file instanceof File) || file.size === 0 || !member?.name.trim() || !member.role.trim()) {
      setMessage(copy.enterTeam);
      return;
    }
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    setTeamUpload(memberId);
    const data = new FormData();
    data.set("envelope", "team_cv");
    data.set("member_id", memberId);
    data.set("name", member.name);
    data.set("role", member.role);
    data.set("file", file);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/bids/draft/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
        body: data,
      });
      const result = await response.json();
      if (response.ok && result.status === "uploaded" && result.memberId === memberId) {
        setTeamMembers((members) =>
          members.map((item) =>
            item.memberId === memberId ? { ...item, cvFileVersionId: result.fileVersionId, cvVersion: 1 } : item,
          ),
        );
        setMessage(interpolate(copy.cvSavedFor, { name: member.name }));
      } else {
        setMessage(response.status === 409 ? copy.cvExists : copy.cvUnconfirmed);
      }
    } catch {
      setMessage(copy.cvNetwork);
    } finally {
      setTeamUpload(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.intro}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {receipt ? (
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">{copy.received}</p>
            <p className="text-muted-foreground">
              {interpolate(copy.receipt, { id: receipt.recordId, date: formatDate(receipt.serverReceivedAt, locale) })}
            </p>
          </div>
        ) : (
          <>
            {(["technical", "financial"] as const).map((envelope) => {
              const fileVersionId = envelope === "technical" ? technicalId : financialId;
              let uploadLabel: string = envelope === "technical" ? copy.uploadTechnical : copy.uploadFinancial;
              if (pendingEnvelope === envelope) uploadLabel = copy.uploading;
              return (
                <form
                  key={envelope}
                  onSubmit={(event) => upload(envelope, event)}
                  className="space-y-2 rounded-md border p-3"
                >
                  <div className="space-y-2">
                    <p className="text-sm font-medium">{envelope === "technical" ? copy.technical : copy.financial}</p>
                    {fileVersionId ? (
                      <span className="text-muted-foreground block text-xs font-normal break-all">
                        {envelope === "technical" ? copy.savedVersion : copy.sealedEnvelope}: {fileVersionId}
                      </span>
                    ) : (
                      <>
                        <label htmlFor={`bid-${envelope}-file`} className="text-sm">
                          {copy.chooseFile}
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
                      {uploadLabel}
                    </Button>
                  ) : null}
                </form>
              );
            })}
            <section className="space-y-3 rounded-md border p-3" aria-label={copy.namedTeam}>
              <div>
                <p className="text-sm font-medium">{copy.proposedTeam}</p>
                <p className="text-muted-foreground text-xs">{copy.teamIntro}</p>
              </div>
              {teamMembers.map((member) => (
                <form
                  key={member.memberId}
                  onSubmit={(event) => uploadTeamCv(member.memberId, event)}
                  className="grid gap-2 rounded-md border p-3 sm:grid-cols-2"
                >
                  <label className="grid gap-1 text-sm">
                    {copy.name}
                    <input
                      required
                      disabled={Boolean(member.cvFileVersionId)}
                      value={member.name}
                      onChange={(event) =>
                        setTeamMembers((items) =>
                          items.map((item) =>
                            item.memberId === member.memberId ? { ...item, name: event.target.value } : item,
                          ),
                        )
                      }
                      className="bg-background h-9 rounded-md border px-3"
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {copy.role}
                    <input
                      required
                      disabled={Boolean(member.cvFileVersionId)}
                      value={member.role}
                      onChange={(event) =>
                        setTeamMembers((items) =>
                          items.map((item) =>
                            item.memberId === member.memberId ? { ...item, role: event.target.value } : item,
                          ),
                        )
                      }
                      className="bg-background h-9 rounded-md border px-3"
                    />
                  </label>
                  {member.cvFileVersionId ? (
                    <p className="text-muted-foreground text-xs sm:col-span-2">
                      {interpolate(copy.cvSaved, { id: member.cvFileVersionId })}
                    </p>
                  ) : (
                    <div className="space-y-2 sm:col-span-2">
                      <input
                        aria-label={interpolate(copy.cvFor, { name: member.name || copy.namedTeam })}
                        name="team-cv"
                        type="file"
                        required
                        className="block w-full text-sm"
                      />
                      <Button type="submit" size="sm" variant="outline" disabled={teamUpload !== null}>
                        {teamUpload === member.memberId ? copy.uploadCv : copy.saveCv}
                      </Button>
                    </div>
                  )}
                </form>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={addTeamMember} disabled={teamUpload !== null}>
                {copy.addMember}
              </Button>
            </section>
            <Button
              type="button"
              onClick={submit}
              disabled={!technicalId || !financialId || pendingSubmit || pendingEnvelope !== null}
            >
              {pendingSubmit ? copy.submitting : copy.submit}
            </Button>
          </>
        )}
        {uncertainEnvelope ? (
          <Button type="button" variant="outline" onClick={() => window.location.reload()}>
            {copy.refreshDraft}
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

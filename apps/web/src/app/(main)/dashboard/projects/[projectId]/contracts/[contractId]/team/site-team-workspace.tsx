"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";

import { XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { FileDropInput } from "@/components/file-drop-input";
type SiteTeamChange = {
  id: string;
  member_id: string;
  team_version: number;
  name: string;
  role: string;
  cv_file_version_id: string;
  cv_version: number;
  change_type: "addition" | "replacement";
  replaces_member_id: string | null;
  reason: string;
  state: string;
  created_at: string;
  approval_id: string | null;
  approval_version: number | null;
  decision: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
};
type SiteTeamRosterMember = {
  member_id: string;
  team_version: number;
  name: string;
  role: string;
  qualification: string | null;
  professional_body: string | null;
  registration_no: string | null;
  years_experience: number | null;
  project_experience: Array<{ project: string; scope: string; role: string; completed_year: number }>;
};
type QueueResponse = {
  status?: string;
  items?: SiteTeamChange[];
  currentTeam?: SiteTeamRosterMember[];
  capabilities?: { canRequest: boolean; canReview: boolean };
};
type Props = { contractId: string };
type CvPreview = {
  changeId: string;
  name: string;
  status: "loading" | "ready" | "unsupported" | "error";
  url?: string;
};
type SiteTeamCopy = (typeof dashboardMessages)[DashboardLocale]["siteTeam"];

function stateVariant(state: string): "default" | "destructive" | "secondary" {
  if (state === "approved") return "default";
  if (state === "rejected") return "destructive";
  return "secondary";
}

function stateLabel(state: string, copy: SiteTeamCopy) {
  switch (state) {
    case "pending":
      return copy.statePending;
    case "approved":
      return copy.stateApproved;
    case "rejected":
      return copy.stateRejected;
    default:
      return state;
  }
}

function previewDescription(status: CvPreview["status"] | undefined, copy: SiteTeamCopy) {
  switch (status) {
    case "loading":
      return copy.previewLoading;
    case "unsupported":
      return copy.previewUnsupported;
    case "error":
      return copy.previewError;
    default:
      return copy.privateFile;
  }
}

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function SiteTeamWorkspace({ contractId, locale }: Props & { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].siteTeam;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<SiteTeamChange[]>([]);
  const [currentTeam, setCurrentTeam] = useState<SiteTeamRosterMember[]>([]);
  const [capabilities, setCapabilities] = useState({ canRequest: false, canReview: false });
  const [changeType, setChangeType] = useState<"addition" | "replacement">("addition");
  const [replacesMemberId, setReplacesMemberId] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [proposalPending, setProposalPending] = useState(false);
  const [pendingReviewIds, setPendingReviewIds] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState("");
  const [cvPreview, setCvPreview] = useState<CvPreview | null>(null);
  const proposalPendingRef = useRef(false);
  const pendingReviewIdsRef = useRef(new Set<string>());
  const reviewReasonsRef = useRef<Record<string, string>>({});
  const fileSelectionAttempt = useRef(0);
  const previewUrl = useRef<string | null>(null);
  const previewRequest = useRef(0);
  const attempt = useRef<{
    fingerprint: string;
    memberId: string;
    uploadCommandId: string;
    requestCommandId: string;
  } | null>(null);
  const reviewAttempts = useRef(new Map<string, string>());
  const focusedChangeTarget = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-team-changes`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as QueueResponse | null;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items) || !Array.isArray(body.currentTeam) || !body.capabilities)
        return setState("unavailable");
      setItems(body.items);
      setCurrentTeam(body.currentTeam);
      setCapabilities(body.capabilities);
      setState("ready");
    } catch {
      setState("unavailable");
    }
  }, [contractId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (state !== "ready" || items.length === 0) return;
    const match = /^#site-team-change-([0-9a-f-]{36})$/i.exec(window.location.hash);
    if (!match || focusedChangeTarget.current === match[1]) return;
    const target = document.getElementById(`site-team-change-${match[1]}`);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: "auto", block: "center" });
      target.focus({ preventScroll: true });
      focusedChangeTarget.current = match[1];
    });
    return () => window.cancelAnimationFrame(frame);
  }, [items, state]);

  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );

  function closePreview() {
    previewRequest.current += 1;
    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }
    setCvPreview(null);
  }

  async function openCvPreview(item: SiteTeamChange) {
    closePreview();
    const requestId = previewRequest.current;
    setCvPreview({ changeId: item.id, name: item.name, status: "loading" });
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-team-changes/${encodeURIComponent(item.id)}/cv`,
        { cache: "no-store", credentials: "same-origin" },
      );
      if (
        !response.ok ||
        response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
        !response.headers.get("cache-control")?.includes("no-store")
      ) {
        throw new Error("CV preview request failed");
      }
      const file = await response.blob();
      if (requestId !== previewRequest.current) return;
      if (file.size > 20 * 1024 * 1024 || file.type !== "application/pdf") {
        setCvPreview({ changeId: item.id, name: item.name, status: "unsupported" });
        return;
      }
      const bytes = await file.slice(0, 5).text();
      if (bytes !== "%PDF-") {
        setCvPreview({ changeId: item.id, name: item.name, status: "unsupported" });
        return;
      }
      const url = URL.createObjectURL(file);
      previewUrl.current = url;
      setCvPreview({ changeId: item.id, name: item.name, status: "ready", url });
    } catch {
      if (requestId === previewRequest.current) setCvPreview({ changeId: item.id, name: item.name, status: "error" });
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (proposalPendingRef.current) return;
    if (
      !file ||
      !name.trim() ||
      !role.trim() ||
      !reason.trim() ||
      (changeType === "replacement" && !currentTeam.some((member) => member.member_id === replacesMemberId))
    )
      return setMessage(copy.completeDetails);
    const csrf = csrfToken();
    if (!csrf) return setMessage(copy.refreshSession);
    const fingerprint = JSON.stringify([
      fileSelectionAttempt.current,
      name.trim(),
      role.trim(),
      reason.trim(),
      changeType,
      replacesMemberId,
      file.name,
      file.size,
      file.lastModified,
    ]);
    if (!attempt.current || attempt.current.fingerprint !== fingerprint)
      attempt.current = {
        fingerprint,
        memberId: crypto.randomUUID(),
        uploadCommandId: crypto.randomUUID(),
        requestCommandId: crypto.randomUUID(),
      };
    proposalPendingRef.current = true;
    setProposalPending(true);
    setMessage("");
    const memberId = attempt.current.memberId;
    const teamVersion = 1;
    try {
      const upload = new FormData();
      upload.set("teamVersion", String(teamVersion));
      upload.set("commandId", attempt.current.uploadCommandId);
      upload.set("file", file);
      const uploaded = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-team-members/${encodeURIComponent(memberId)}/cv`,
        { method: "POST", headers: { "x-csrf-token": csrf }, body: upload },
      );
      const uploadBody = (await uploaded.json().catch(() => null)) as {
        status?: string;
        data?: { cv_file_version_id?: string; cv_version?: number };
      } | null;
      if (
        !uploaded.ok ||
        uploadBody?.status !== "uploaded" ||
        !uploadBody.data?.cv_file_version_id ||
        !uploadBody.data.cv_version
      ) {
        setMessage(uploaded.status === 409 ? copy.uploadConflict : copy.uploadFailed);
        return;
      }
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-team-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({
          commandId: attempt.current.requestCommandId,
          memberId,
          teamVersion,
          name: name.trim(),
          role: role.trim(),
          reason: reason.trim(),
          cvFileVersionId: uploadBody.data.cv_file_version_id,
          cvVersion: uploadBody.data.cv_version,
          changeType,
          replacesMemberId: changeType === "replacement" ? replacesMemberId : null,
        }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (!response.ok || body?.status !== "created") {
        setMessage(response.status === 409 ? copy.requestConflict : copy.requestNotConfirmed);
        return;
      }
      attempt.current = null;
      clearDirty("site-team:proposal");
      setName("");
      setRole("");
      setReason("");
      setChangeType("addition");
      setReplacesMemberId("");
      setFile(null);
      setMessage(copy.submitted);
      await refresh();
    } catch {
      setMessage(copy.resultUnconfirmed);
    } finally {
      proposalPendingRef.current = false;
      setProposalPending(false);
    }
  }

  async function review(item: SiteTeamChange, decision: "approved" | "rejected") {
    if (pendingReviewIdsRef.current.has(item.id)) return;
    const submittedReason = reviewReasonsRef.current[item.id] ?? "";
    const reasonText = submittedReason.trim();
    if (!reasonText) return setMessage(copy.reviewReasonRequired);
    const csrf = csrfToken();
    if (!csrf) return setMessage(copy.refreshSession);
    const fingerprint = JSON.stringify([item.id, item.team_version, item.cv_version, decision, reasonText]);
    const commandId = reviewAttempts.current.get(fingerprint) ?? crypto.randomUUID();
    reviewAttempts.current.set(fingerprint, commandId);
    pendingReviewIdsRef.current.add(item.id);
    setPendingReviewIds(new Set(pendingReviewIdsRef.current));
    setMessage("");
    try {
      const response = await fetch(`/api/site-team-changes/${encodeURIComponent(item.id)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({
          commandId,
          teamVersion: item.team_version,
          cvVersion: item.cv_version,
          decision,
          reason: reasonText,
        }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (!response.ok || body?.status !== "recorded") {
        setMessage(response.status === 409 ? copy.stale : copy.reviewFailed);
        return;
      }
      reviewAttempts.current.delete(fingerprint);
      if (reviewReasonsRef.current[item.id] === submittedReason) {
        clearDirty(`site-team:review:${item.id}`);
      }
      setMessage(
        interpolate(copy.decisionRecorded, {
          decision: decision === "approved" ? copy.stateApproved : copy.stateRejected,
        }),
      );
      await refresh();
    } catch {
      setMessage(copy.resultUnconfirmed);
    } finally {
      pendingReviewIdsRef.current.delete(item.id);
      setPendingReviewIds(new Set(pendingReviewIdsRef.current));
    }
  }

  if (state === "hidden") return <p role="status">{copy.unavailableContract}</p>;
  if (state === "loading") return <p role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p role="status">{copy.unavailable}</p>;

  function renderPreview() {
    if (cvPreview?.status === "ready" && cvPreview.url) {
      return (
        <iframe
          title={interpolate(copy.previewTitle, { name: cvPreview.name })}
          src={cvPreview.url}
          className="h-full min-h-0 w-full rounded-md border"
        />
      );
    }
    if (cvPreview?.status === "loading") {
      return (
        <div role="status" className="text-muted-foreground grid place-items-center rounded-md border">
          {copy.previewLoading}
        </div>
      );
    }
    return (
      <div className="text-muted-foreground grid place-items-center rounded-md border p-6 text-center">
        {cvPreview ? (
          <Link
            className="underline underline-offset-4"
            href={`/api/contracts/${encodeURIComponent(contractId)}/site-team-changes/${encodeURIComponent(cvPreview.changeId)}/cv`}
            download
          >
            {copy.secureFile}
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
      {capabilities.canRequest ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.proposeTitle}</CardTitle>
            <CardDescription>{copy.proposeDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 md:grid-cols-2" onChange={() => markDirty("site-team:proposal")} onSubmit={submit}>
              <div className="space-y-2">
                <Label htmlFor="team-change-type">{copy.changeType}</Label>
                <select
                  id="team-change-type"
                  className="border-input bg-background ring-offset-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                  value={changeType}
                  disabled={proposalPending}
                  onChange={(event) => {
                    setChangeType(event.target.value as "addition" | "replacement");
                    setReplacesMemberId("");
                  }}
                >
                  <option value="addition">{copy.changeAddition}</option>
                  <option value="replacement">{copy.changeReplacement}</option>
                </select>
              </div>
              {changeType === "replacement" ? (
                <div className="space-y-2">
                  <Label htmlFor="team-replacement-target">{copy.replaceMember}</Label>
                  <select
                    id="team-replacement-target"
                    className="border-input bg-background ring-offset-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                    value={replacesMemberId}
                    disabled={proposalPending}
                    onChange={(event) => setReplacesMemberId(event.target.value)}
                    required
                  >
                    <option value="">{copy.selectMember}</option>
                    {currentTeam.map((member) => (
                      <option key={member.member_id} value={member.member_id} dir="auto">
                        {member.name} · {member.role}
                      </option>
                    ))}
                  </select>
                  <p className="text-muted-foreground text-sm">{copy.currentTeamOnly}</p>
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="team-member-name">{copy.name}</Label>
                <Input
                  id="team-member-name"
                  autoComplete="name"
                  value={name}
                  disabled={proposalPending}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="team-member-role">{copy.role}</Label>
                <Input id="team-member-role" value={role} disabled={proposalPending} onChange={(event) => setRole(event.target.value)} required />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="team-member-reason">{copy.reason}</Label>
                <Textarea
                  id="team-member-reason"
                  value={reason}
                  disabled={proposalPending}
                  onChange={(event) => setReason(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="team-member-cv">{copy.cv}</Label>
                <FileDropInput
                  id="team-member-cv"
                  type="file"
                  disabled={proposalPending}
                  onChange={(event) => {
                    fileSelectionAttempt.current += 1;
                    attempt.current = null;
                    setFile(event.target.files?.[0] ?? null);
                  }}
                  required
                />
                <p className="text-muted-foreground text-sm">{copy.privateFile}</p>
              </div>
              <Button type="submit" disabled={proposalPending} className="md:col-span-2 md:justify-self-start">
                {proposalPending ? copy.submitting : copy.submit}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">{copy.currentTeam}</h2>
          <p className="text-muted-foreground text-sm">{copy.currentTeamDescription}</p>
        </div>
        {currentTeam.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-sm">{copy.noCurrentTeam}</CardContent>
          </Card>
        ) : (
          currentTeam.map((member) => (
            <Card key={member.member_id}>
              <CardHeader>
                <CardTitle className="text-base"><bdi dir="auto">{member.name}</bdi></CardTitle>
                <CardDescription>
                  <bdi dir="auto">{member.role}</bdi> · {interpolate(copy.teamVersion, { version: member.team_version })}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
                {member.qualification ? (
                  <p>
                    <strong>{copy.qualification}:</strong> <bdi dir="auto">{member.qualification}</bdi>
                  </p>
                ) : null}
                {member.professional_body ? (
                  <p>
                    <strong>{copy.professionalBody}:</strong> <bdi dir="auto">{member.professional_body}</bdi>
                  </p>
                ) : null}
                {member.registration_no ? (
                  <p>
                    <strong>{copy.registrationNo}:</strong> <bdi dir="auto">{member.registration_no}</bdi>
                  </p>
                ) : null}
                {member.years_experience !== null ? (
                  <p>
                    <strong>{copy.yearsExperience}:</strong> {member.years_experience}
                  </p>
                ) : null}
                {member.project_experience.length > 0 ? (
                  <div className="sm:col-span-2">
                    <strong>{copy.projectExperience}:</strong>
                    <ul className="mt-1 list-inside list-disc">
                      {member.project_experience.map((experience) => (
                        <li key={`${member.member_id}-${experience.project}-${experience.completed_year}`}>
                          <bdi dir="auto">{experience.project}</bdi> · <bdi dir="auto">{experience.scope}</bdi> ·{" "}
                          <bdi dir="auto">{experience.role}</bdi> · <bdi dir="ltr">{experience.completed_year}</bdi>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </section>
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">{copy.requestsTitle}</h2>
          <p className="text-muted-foreground text-sm">{copy.requestsDescription}</p>
          <p className="text-muted-foreground text-sm">{copy.commencementGate}</p>
        </div>
        {items.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-sm">{copy.noRequests}</CardContent>
          </Card>
        ) : (
          items.map((item) => (
            <Card key={item.id} id={`site-team-change-${item.id}`} tabIndex={-1}>
              <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <CardTitle className="text-base">{item.name}</CardTitle>
                  <CardDescription>
                    {item.role} · {item.change_type === "replacement" ? copy.changeReplacement : copy.changeAddition} ·{" "}
                    {interpolate(copy.cvVersion, { version: item.cv_version })}
                  </CardDescription>
                </div>
                <Badge variant={stateVariant(item.state)}>{stateLabel(item.state, copy)}</Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <p dir="auto" className="text-sm">{item.reason}</p>
                {capabilities.canReview ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="outline" onClick={() => void openCvPreview(item)}>
                      {copy.previewCv}
                    </Button>
                    {item.state === "pending" ? (
                      <>
                        <div className="min-w-56 flex-1 space-y-2">
                          <Label htmlFor={`review-reason-${item.id}`}>{copy.reviewReason}</Label>
                          <Input
                            id={`review-reason-${item.id}`}
                            value={reviewReasons[item.id] ?? ""}
                            onChange={(event) => {
                              reviewReasonsRef.current = { ...reviewReasonsRef.current, [item.id]: event.target.value };
                              markDirty(`site-team:review:${item.id}`);
                              setReviewReasons(reviewReasonsRef.current);
                            }}
                          />
                        </div>
                        <Button disabled={pendingReviewIds.has(item.id)} onClick={() => void review(item, "approved")}>
                          {copy.approve}
                        </Button>
                        <Button
                          variant="destructive"
                          disabled={pendingReviewIds.has(item.id)}
                          onClick={() => void review(item, "rejected")}
                        >
                          {copy.reject}
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                {item.review_reason ? (
                  <p className="text-muted-foreground text-sm">
                    {interpolate(copy.consultantReview, { reason: item.review_reason })}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </section>
      {message ? (
        <p role="status" aria-live="polite" className="text-sm">
          {message}
        </p>
      ) : null}
      <Dialog open={cvPreview !== null} onOpenChange={(open) => !open && closePreview()}>
        <DialogContent
          lang={locale}
          dir={locale === "ar" ? "rtl" : "ltr"}
          className="grid h-[min(88vh,900px)] w-full grid-rows-[auto_1fr] sm:max-w-5xl"
          showCloseButton={false}
        >
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute end-2 top-2"
              aria-label={copy.closePreview}
            >
              <XIcon aria-hidden="true" />
            </Button>
          </DialogClose>
          <DialogHeader>
            <DialogTitle>
              {cvPreview ? interpolate(copy.previewTitle, { name: cvPreview.name }) : copy.previewCv}
            </DialogTitle>
            <DialogDescription>{previewDescription(cvPreview?.status, copy)}</DialogDescription>
          </DialogHeader>
          {renderPreview()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

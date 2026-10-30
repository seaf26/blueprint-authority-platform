"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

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
type QueueResponse = {
  status?: string;
  items?: SiteTeamChange[];
  capabilities?: { canRequest: boolean; canReview: boolean };
};
type Props = { contractId: string };

function stateVariant(state: string): "default" | "destructive" | "secondary" {
  if (state === "approved") return "default";
  if (state === "rejected") return "destructive";
  return "secondary";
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

export function SiteTeamWorkspace({ contractId }: Props) {
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<SiteTeamChange[]>([]);
  const [capabilities, setCapabilities] = useState({ canRequest: false, canReview: false });
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState("");
  const [message, setMessage] = useState("");
  const attempt = useRef<{
    fingerprint: string;
    memberId: string;
    uploadCommandId: string;
    requestCommandId: string;
  } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-team-changes`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as QueueResponse | null;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items) || !body.capabilities) return setState("unavailable");
      setItems(body.items);
      setCapabilities(body.capabilities);
      setState("ready");
    } catch {
      setState("unavailable");
    }
  }, [contractId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !name.trim() || !role.trim() || !reason.trim())
      return setMessage("Complete the person details and attach their CV.");
    const csrf = csrfToken();
    if (!csrf) return setMessage("Refresh the page to restore the secure session.");
    const fingerprint = JSON.stringify([
      name.trim(),
      role.trim(),
      reason.trim(),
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
    setPendingId("new");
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
        setMessage(
          uploaded.status === 409
            ? "This CV upload already exists. Start again with a new member record."
            : "The CV was not confirmed as stored. Retry the upload.",
        );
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
        }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (!response.ok || body?.status !== "created") {
        setMessage(
          response.status === 409
            ? "The request conflicted with a current version. Refresh and review the queue."
            : "The team request was not confirmed. The uploaded CV remains safely stored.",
        );
        return;
      }
      attempt.current = null;
      setName("");
      setRole("");
      setReason("");
      setFile(null);
      setMessage("Team member submitted for Consultant review.");
      await refresh();
    } catch {
      setMessage("The request result is not confirmed. Refresh the queue before retrying.");
    } finally {
      setPendingId("");
    }
  }

  async function review(item: SiteTeamChange, decision: "approved" | "rejected") {
    const reasonText = reviewReasons[item.id]?.trim() ?? "";
    if (!reasonText) return setMessage("Enter a review reason before recording the decision.");
    const csrf = csrfToken();
    if (!csrf) return setMessage("Refresh the page to restore the secure session.");
    setPendingId(item.id);
    setMessage("");
    try {
      const response = await fetch(`/api/site-team-changes/${encodeURIComponent(item.id)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({
          commandId: crypto.randomUUID(),
          teamVersion: item.team_version,
          cvVersion: item.cv_version,
          decision,
          reason: reasonText,
        }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (!response.ok || body?.status !== "recorded") {
        setMessage(
          response.status === 409
            ? "This request changed before review. Refresh and check its current state."
            : "The review decision was not confirmed.",
        );
        return;
      }
      setMessage(`Decision ${decision} recorded.`);
      await refresh();
    } catch {
      setMessage("The review result is not confirmed. Refresh before retrying.");
    } finally {
      setPendingId("");
    }
  }

  if (state === "hidden") return <p role="status">This Contract is unavailable for your current account.</p>;
  if (state === "loading") return <p role="status">Loading current contract team requests…</p>;
  if (state === "unavailable") return <p role="status">Team requests could not be loaded. Refresh to try again.</p>;

  return (
    <div className="flex flex-col gap-6">
      {capabilities.canRequest ? (
        <Card>
          <CardHeader>
            <CardTitle>Propose a team member</CardTitle>
            <CardDescription>
              Submit a named person, role, reason, and CV for Consultant review. This screen proposes additions;
              replacement requests need a verified current team roster.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
              <div className="space-y-2">
                <Label htmlFor="team-member-name">Full name</Label>
                <Input
                  id="team-member-name"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="team-member-role">Proposed role</Label>
                <Input id="team-member-role" value={role} onChange={(event) => setRole(event.target.value)} required />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="team-member-reason">Request reason</Label>
                <Textarea
                  id="team-member-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="team-member-cv">CV document</Label>
                <Input
                  id="team-member-cv"
                  type="file"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  required
                />
                <p className="text-muted-foreground text-sm">
                  The private file is pinned to this person and Contract version.
                </p>
              </div>
              <Button type="submit" disabled={pendingId === "new"} className="md:col-span-2 md:justify-self-start">
                {pendingId === "new" ? "Submitting…" : "Submit for review"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Proposed team members</h2>
          <p className="text-muted-foreground text-sm">Requests and latest Consultant decisions for this Contract.</p>
        </div>
        {items.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-sm">No team change requests have been recorded.</CardContent>
          </Card>
        ) : (
          items.map((item) => (
            <Card key={item.id}>
              <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <CardTitle className="text-base">{item.name}</CardTitle>
                  <CardDescription>
                    {item.role} · {item.change_type} · CV version {item.cv_version}
                  </CardDescription>
                </div>
                <Badge variant={stateVariant(item.state)}>{item.state}</Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm">{item.reason}</p>
                {capabilities.canReview ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button asChild variant="outline">
                      <Link
                        href={`/api/contracts/${encodeURIComponent(contractId)}/site-team-changes/${encodeURIComponent(item.id)}/cv`}
                        target="_blank"
                      >
                        Open CV
                      </Link>
                    </Button>
                    {item.state === "pending" ? (
                      <>
                        <div className="min-w-56 flex-1 space-y-2">
                          <Label htmlFor={`review-reason-${item.id}`}>Review reason</Label>
                          <Input
                            id={`review-reason-${item.id}`}
                            value={reviewReasons[item.id] ?? ""}
                            onChange={(event) =>
                              setReviewReasons((current) => ({ ...current, [item.id]: event.target.value }))
                            }
                          />
                        </div>
                        <Button disabled={pendingId === item.id} onClick={() => void review(item, "approved")}>
                          Approve
                        </Button>
                        <Button
                          variant="destructive"
                          disabled={pendingId === item.id}
                          onClick={() => void review(item, "rejected")}
                        >
                          Reject
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                {item.review_reason ? (
                  <p className="text-muted-foreground text-sm">Consultant review: {item.review_reason}</p>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </section>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}

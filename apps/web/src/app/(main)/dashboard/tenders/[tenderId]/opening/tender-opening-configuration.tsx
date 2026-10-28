"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

type Candidate = {
  accountId: string;
  label: string;
  roleReference: "owner-tender-committee-chair" | "owner-tender-committee-member";
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function TenderOpeningConfiguration({
  tenderId,
  expectedVersion,
  candidates,
  initialMemberIds,
  initialChairId,
  initialOpeningAt,
  initialRequiredAttendance,
}: {
  tenderId: string;
  expectedVersion: number;
  candidates: Candidate[];
  initialMemberIds: string[];
  initialChairId: string;
  initialOpeningAt: string | null;
  initialRequiredAttendance: number;
}) {
  const [memberIds, setMemberIds] = useState(() =>
    initialMemberIds.filter((id) => candidates.some((candidate) => candidate.accountId === id)),
  );
  const [chairId, setChairId] = useState(initialChairId);
  const [openingAt, setOpeningAt] = useState("");
  const [requiredAttendance, setRequiredAttendance] = useState(String(initialRequiredAttendance));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const command = useRef<{ fingerprint: string; id: string } | null>(null);

  const chairCandidates = candidates.filter((candidate) => candidate.roleReference === "owner-tender-committee-chair");
  let saveLabel = "Save new schedule version";
  if (expectedVersion === 0) saveLabel = "Save committee and schedule";
  if (pending) saveLabel = "Saving…";

  useEffect(() => {
    setOpeningAt(localDateTime(initialOpeningAt));
  }, [initialOpeningAt]);

  function toggleMember(accountId: string) {
    const next = memberIds.includes(accountId) ? memberIds.filter((id) => id !== accountId) : [...memberIds, accountId];
    setMemberIds(next);
    if (!next.includes(chairId)) setChairId("");
  }

  async function save() {
    const attendance = Number(requiredAttendance);
    if (
      !chairId ||
      !memberIds.includes(chairId) ||
      !openingAt ||
      !Number.isSafeInteger(attendance) ||
      attendance < 1 ||
      attendance > memberIds.length
    ) {
      setMessage(
        "Choose a chair, include the chair in the committee, and set a valid attendance threshold and opening time.",
      );
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore your secure session.");
      return;
    }
    const payload = {
      expectedVersion,
      chairAccountId: chairId,
      memberAccountIds: [...memberIds].sort(),
      requiredAttendance: attendance,
      openingAt: new Date(openingAt).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    };
    const fingerprint = JSON.stringify(payload);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    const commandId = command.current.id;
    setPending(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/opening/configurations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: JSON.stringify({ ...payload, commandId }),
      });
      if (response.status === 201 || response.status === 200) {
        command.current = null;
        setMessage("The committee and schedule were saved. Refreshing the opening workspace…");
        window.location.reload();
      } else if (response.status === 409) {
        command.current = null;
        setMessage("The opening setup changed since this page loaded. Refresh and try again.");
      } else if (response.status === 403) {
        command.current = null;
        setMessage("Your current account does not have permission to configure this Tender.");
      } else if (response.status === 422) {
        command.current = null;
        setMessage("The schedule or committee is not valid. The opening time must be after the bid deadline.");
      } else {
        setMessage("The setup could not be saved. Retry to safely check the same command.");
      }
    } catch {
      setMessage("The request could not reach the server. Retry to safely check the same command.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4 rounded-md border p-4">
      <div>
        <h2 className="font-semibold">Committee and schedule</h2>
        <p className="text-muted-foreground text-sm">
          Only people with current committee grants for this Tender are listed.
        </p>
      </div>
      {candidates.length === 0 ? (
        <p className="text-sm">
          No eligible committee accounts are available. Ask an authorized company administrator to grant Tender-scoped
          committee access first.
        </p>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Committee members</legend>
            {candidates.map((candidate) => (
              <label key={candidate.accountId} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={memberIds.includes(candidate.accountId)}
                  onChange={() => toggleMember(candidate.accountId)}
                  className="mt-1"
                />
                <span>
                  <span className="block font-medium">{candidate.label}</span>
                  <span className="text-muted-foreground">
                    {candidate.roleReference === "owner-tender-committee-chair" ? "Chair eligible" : "Committee member"}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">Committee chair</span>
            <select
              className="bg-background h-10 rounded-md border px-3"
              value={chairId}
              onChange={(event) => setChairId(event.target.value)}
            >
              <option value="">Choose a chair</option>
              {chairCandidates
                .filter((candidate) => memberIds.includes(candidate.accountId))
                .map((candidate) => (
                  <option key={candidate.accountId} value={candidate.accountId}>
                    {candidate.label}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid max-w-xs gap-2 text-sm">
            <span className="font-medium">Minimum attendees</span>
            <input
              className="bg-background h-10 rounded-md border px-3"
              type="number"
              min={1}
              max={memberIds.length}
              value={requiredAttendance}
              onChange={(event) => setRequiredAttendance(event.target.value)}
            />
          </label>
          <label className="grid max-w-sm gap-2 text-sm">
            <span className="font-medium">Scheduled opening time</span>
            <input
              className="bg-background h-10 rounded-md border px-3"
              type="datetime-local"
              value={openingAt}
              onChange={(event) => setOpeningAt(event.target.value)}
            />
          </label>
          <Button type="button" disabled={pending || candidates.length === 0} onClick={save}>
            {saveLabel}
          </Button>
        </>
      )}
      {message ? (
        <p aria-live="polite" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </section>
  );
}

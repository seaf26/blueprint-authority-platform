"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { dashboardMessages, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { projectDateTimeInputToIso, projectDateTimeIsoToInput } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import {
  tenderOpeningConfigurationFingerprint,
  type TenderOpeningConfigurationDraft,
} from "@/lib/tender-opening-configuration-state.mjs";

type Candidate = {
  accountId: string;
  label: string;
  roleReference: "owner-tender-committee-chair" | "owner-tender-committee-member";
};
type Copy = (typeof dashboardMessages)[DashboardLocale]["tenderOpeningWorkspace"]["configuration"];

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function TenderOpeningConfiguration({
  tenderId,
  locale,
  copy,
  timeZone,
  expectedVersion,
  candidates,
  initialMemberIds,
  initialChairId,
  initialOpeningAt,
  initialRequiredAttendance,
}: {
  tenderId: string;
  locale: DashboardLocale;
  copy: Copy;
  timeZone: string;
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
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = `tender-opening-configuration-${tenderId}`;
  const command = useRef<{ fingerprint: string; id: string } | null>(null);

  const initialFingerprint = tenderOpeningConfigurationFingerprint({
    memberAccountIds: initialMemberIds.filter((id) => candidates.some((candidate) => candidate.accountId === id)),
    chairAccountId: initialChairId,
    openingAt: initialOpeningAt ? projectDateTimeIsoToInput(initialOpeningAt, timeZone) : "",
    requiredAttendance: initialRequiredAttendance,
  });

  const chairCandidates = candidates.filter((candidate) => candidate.roleReference === "owner-tender-committee-chair");
  let saveLabel: string = copy.saveVersion;
  if (expectedVersion === 0) saveLabel = copy.saveInitial;
  if (pending) saveLabel = copy.saving;

  useEffect(() => {
    setOpeningAt(initialOpeningAt ? projectDateTimeIsoToInput(initialOpeningAt, timeZone) : "");
  }, [initialOpeningAt, timeZone]);

  function updateDirtyState(draft: TenderOpeningConfigurationDraft) {
    if (tenderOpeningConfigurationFingerprint(draft) === initialFingerprint) {
      clearDirty(dirtyKey);
    } else {
      markDirty(dirtyKey);
    }
  }

  function toggleMember(accountId: string) {
    const next = memberIds.includes(accountId) ? memberIds.filter((id) => id !== accountId) : [...memberIds, accountId];
    const nextChairId = next.includes(chairId) ? chairId : "";
    setMemberIds(next);
    if (nextChairId !== chairId) setChairId(nextChairId);
    updateDirtyState({
      memberAccountIds: next,
      chairAccountId: nextChairId,
      openingAt,
      requiredAttendance,
    });
  }

  async function save() {
    const attendance = Number(requiredAttendance);
    const openingAtIso = projectDateTimeInputToIso(openingAt, timeZone);
    if (
      !chairId ||
      !memberIds.includes(chairId) ||
      !openingAtIso ||
      !Number.isSafeInteger(attendance) ||
      attendance < 1 ||
      attendance > memberIds.length
    ) {
      setMessage(!openingAtIso ? dashboardMessages[locale].projectTimeInputInvalid : copy.invalid);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.csrf);
      return;
    }
    const payload = {
      expectedVersion,
      chairAccountId: chairId,
      memberAccountIds: [...memberIds].sort(),
      requiredAttendance: attendance,
      openingAt: openingAtIso,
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
        clearDirty(dirtyKey);
        setMessage(copy.saved);
        window.location.reload();
      } else if (response.status === 409) {
        command.current = null;
        setMessage(copy.conflict);
      } else if (response.status === 403) {
        command.current = null;
        setMessage(copy.denied);
      } else if (response.status === 422) {
        command.current = null;
        setMessage(copy.rejected);
      } else {
        setMessage(copy.unavailable);
      }
    } catch {
      setMessage(copy.network);
    } finally {
      setPending(false);
    }
  }

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-4 rounded-md border p-4">
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedChanges}</p> : null}
      <div>
        <h2 className="font-semibold">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
        <ProjectTimeZoneNote locale={locale} timeZone={timeZone} className="text-muted-foreground text-xs" />
      </div>
      {candidates.length === 0 ? (
        <p className="text-sm">{copy.noCandidates}</p>
      ) : (
        <>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{copy.members}</legend>
            {candidates.map((candidate) => (
              <label key={candidate.accountId} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={memberIds.includes(candidate.accountId)}
                  disabled={pending}
                  onChange={() => toggleMember(candidate.accountId)}
                  className="mt-1"
                />
                <span>
                  <span className="block font-medium" dir="auto">{candidate.label}</span>
                  <span className="text-muted-foreground">
                    {candidate.roleReference === "owner-tender-committee-chair" ? copy.chairEligible : copy.member}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">{copy.chair}</span>
            <select
              className="bg-background h-10 rounded-md border px-3"
              disabled={pending}
              value={chairId}
              onChange={(event) => {
                const nextChairId = event.target.value;
                setChairId(nextChairId);
                updateDirtyState({
                  memberAccountIds: memberIds,
                  chairAccountId: nextChairId,
                  openingAt,
                  requiredAttendance,
                });
              }}
            >
              <option value="">{copy.chooseChair}</option>
              {chairCandidates
                .filter((candidate) => memberIds.includes(candidate.accountId))
                .map((candidate) => (
                  <option dir="auto" key={candidate.accountId} value={candidate.accountId}>
                    {candidate.label}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid max-w-xs gap-2 text-sm">
            <span className="font-medium">{copy.minimumAttendees}</span>
            <input
              className="bg-background h-10 rounded-md border px-3"
              type="number"
              dir="ltr"
              disabled={pending}
              min={1}
              max={memberIds.length}
              value={requiredAttendance}
              onChange={(event) => {
                const nextRequiredAttendance = event.target.value;
                setRequiredAttendance(nextRequiredAttendance);
                updateDirtyState({
                  memberAccountIds: memberIds,
                  chairAccountId: chairId,
                  openingAt,
                  requiredAttendance: nextRequiredAttendance,
                });
              }}
            />
          </label>
          <label className="grid max-w-sm gap-2 text-sm">
            <span className="font-medium">{copy.scheduledTime}</span>
            <input
              className="bg-background h-10 rounded-md border px-3"
              type="datetime-local"
              dir="ltr"
              disabled={pending}
              value={openingAt}
              onChange={(event) => {
                const nextOpeningAt = event.target.value;
                setOpeningAt(nextOpeningAt);
                updateDirtyState({
                  memberAccountIds: memberIds,
                  chairAccountId: chairId,
                  openingAt: nextOpeningAt,
                  requiredAttendance,
                });
              }}
            />
          </label>
          <Button type="button" disabled={pending || candidates.length === 0} onClick={save}>
            {saveLabel}
          </Button>
        </>
      )}
      {message ? <p aria-live="polite" className="text-muted-foreground text-sm" role="status">{message}</p> : null}
    </section>
  );
}

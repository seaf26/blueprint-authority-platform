import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderOpeningWorkspace } from "@/server/auth/bff";

import { TenderOpeningActions } from "./tender-opening-actions";
import { TenderOpeningConfiguration } from "./tender-opening-configuration";

export const metadata: Metadata = { title: "Tender opening | Blueprint Authority" };

const ROLE_LABELS: Record<string, string> = {
  "owner-tender-committee-chair": "Committee Chair",
  "owner-tender-committee-member": "Committee Member",
};

const BLOCKER_LABELS: Record<string, string> = {
  "committee-configuration-missing": "The committee roster and attendance threshold have not been configured.",
  "scheduled-time-not-reached": "The scheduled opening time has not arrived.",
  "attendance-threshold-not-met": "The required number of appointed attendees has not checked in.",
  "financial-envelope-protection-unvalidated":
    "Financial envelope protection has not been validated, so the system cannot reveal bid material.",
};

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderOpeningWorkspace(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <Card>
        <CardHeader>
          <CardTitle>Opening workspace unavailable</CardTitle>
          <CardDescription>
            {result.status === "denied"
              ? "A current Owner Procurement Manager or appointed committee grant for this Tender is required."
              : "The Tender opening records could not be loaded."}
          </CardDescription>
        </CardHeader>
      </Card>
    );

  const { workspace } = result;
  const ownAppointment = workspace.configuration?.members.find(
    (member) => member.accountId === workspace.viewer.accountId,
  );
  const canCheckIn = Boolean(ownAppointment && !ownAppointment.checkedIn && workspace.readiness.timeReached);
  const canConfigure = workspace.viewer.roleReference === "owner-procurement-manager";
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tender opening</h1>
        <p className="text-muted-foreground text-sm">
          Check the committee roster, scheduled time, and attendance before opening. This page never displays bid files
          or amounts.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Opening readiness</CardTitle>
          <CardDescription>
            {workspace.configuration
              ? `Scheduled for ${new Date(workspace.configuration.openingAt).toLocaleString()}`
              : "No committee configuration has been saved for this Tender."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {workspace.configuration ? (
            <p className="text-sm">
              Attendance: {workspace.attendance.presentCount} of {workspace.attendance.requiredCount} required · Chair:{" "}
              {workspace.configuration.members.find(
                (member) => member.accountId === workspace.configuration?.chairAccountId,
              )?.label ?? "Not found"}
            </p>
          ) : null}
          <div className="space-y-2">
            {workspace.readiness.blockers.map((blocker) => (
              <p key={blocker} className="rounded-md border px-3 py-2 text-sm">
                {BLOCKER_LABELS[blocker] ?? "A Tender opening requirement is not ready."}
              </p>
            ))}
          </div>
          {canCheckIn ? <TenderOpeningActions tenderId={tenderId} /> : null}
        </CardContent>
      </Card>
      {canConfigure ? (
        <Card>
          <CardContent className="pt-6">
            <TenderOpeningConfiguration
              tenderId={tenderId}
              expectedVersion={workspace.configuration?.version ?? 0}
              candidates={workspace.eligibleMembers}
              initialMemberIds={workspace.configuration?.members.map((member) => member.accountId) ?? []}
              initialChairId={workspace.configuration?.chairAccountId ?? ""}
              initialOpeningAt={workspace.configuration?.openingAt ?? null}
              initialRequiredAttendance={workspace.configuration?.requiredAttendance ?? 1}
            />
          </CardContent>
        </Card>
      ) : null}
      {workspace.configuration ? (
        <Card>
          <CardHeader>
            <CardTitle>Appointed committee</CardTitle>
            <CardDescription>
              Minimum attendance: {workspace.configuration.requiredAttendance} of {workspace.configuration.memberCount}{" "}
              appointed accounts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {workspace.configuration.members.map((member) => (
              <div
                key={member.accountId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{member.label}</p>
                  <p className="text-muted-foreground">{ROLE_LABELS[member.roleReference] ?? "Committee member"}</p>
                </div>
                <p className="text-muted-foreground">
                  {member.checkedIn
                    ? `Checked in ${member.checkedInAt ? new Date(member.checkedInAt).toLocaleString() : ""}`
                    : "Not checked in"}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Official opening is unavailable</CardTitle>
          <CardDescription>
            The financial-file encryption and approved signature method still need validation. The system keeps
            envelopes sealed and minutes unofficial until those are configured.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}

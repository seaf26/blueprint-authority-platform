import { NextResponse } from "next/server";

import { isInviteMessage, isOutsideInvitee } from "@/components/tender/outside-invitees";
import { isListOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ projectId: string; tenderId: string }> };

/** Invite more contractor companies, on the platform or by email, before prequalification closes (spec 360). */
export async function POST(request: Request, { params }: Context) {
  const { projectId, tenderId } = await params;
  if (!isUuid(projectId) || !isUuid(tenderId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/projects/${projectId}/tenders/${tenderId}/invitations`, {
    companyIds: { check: isListOf(isUuid, 0, 100) },
    invitees: { check: isListOf(isOutsideInvitee, 0, 100), optional: true },
    message: { check: isInviteMessage, optional: true },
  });
}

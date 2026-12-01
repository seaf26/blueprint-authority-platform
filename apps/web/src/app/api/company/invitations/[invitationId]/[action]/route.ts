import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const ACTIONS = ["resend", "revoke"];

export async function POST(request: Request, { params }: { params: Promise<{ invitationId: string; action: string }> }): Promise<NextResponse> {
  const { invitationId, action } = await params;
  if (!isUuid(invitationId) || !ACTIONS.includes(action)) return NextResponse.json({ status: "failed", code: "INVITATION_NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/invitations/${invitationId}/commands:${action}`);
}

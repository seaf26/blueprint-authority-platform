import { NextResponse } from "next/server";

import { isInviteMessage, isOutsideInvitee } from "@/components/tender/outside-invitees";
import { isListOf, isOneOf, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ projectId: string }> };

const KEY = /^[A-Za-z0-9._:-]{3,128}$/;

/** Public or invite-only, saved under the Idempotency-Key the tender will be published with (spec 360). */
export async function POST(request: Request, { params }: Context) {
  const { projectId } = await params;
  const key = request.headers.get("idempotency-key") ?? "";
  if (!isUuid(projectId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  if (!KEY.test(key)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  return sessionCommand(
    request,
    `/api/v1/projects/${projectId}/tender-access-intents`,
    {
      visibility: { check: isOneOf(["public", "invited"]) },
      companyIds: { check: isListOf(isUuid, 0, 100) },
      invitees: { check: isListOf(isOutsideInvitee, 0, 100), optional: true },
      message: { check: isInviteMessage, optional: true },
    },
    "POST",
    { "Idempotency-Key": key },
  );
}

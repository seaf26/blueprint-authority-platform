import { NextResponse } from "next/server";

import { isText, sessionCommand, UUID } from "@/server/onboarding/route-helpers";

type RouteContext = { params: Promise<{ tenderId: string }> };

/** Owner request 19 Dec 2026: move the time until which bidders may ask questions. */
export async function POST(request: Request, { params }: RouteContext) {
  const { tenderId } = await params;
  const commandId = request.headers.get("Idempotency-Key") ?? "";
  if (!UUID.test(tenderId) || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId)) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  return sessionCommand(
    request,
    `/api/v1/tenders/${tenderId}/commands:extend-clarification-deadline`,
    { deadline_at: { check: isText(40) }, reason: { check: isText(1000) } },
    "POST",
    { "Idempotency-Key": commandId },
  );
}

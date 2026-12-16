import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** Who else is typing in the team chat right now: names only (owner request 16 Dec 2026). */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  if ([...new URL(request.url).searchParams.keys()].length > 0) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  return sessionRead(request, `/api/v1/contracts/${contractId}/team-chat/typing`);
}

/** Says this person started or stopped typing. Only true or false is sent, never any text. */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  return sessionCommand(request, `/api/v1/contracts/${contractId}/team-chat/typing`, {
    typing: { check: (value) => typeof value === "boolean" },
  });
}

import { NextResponse } from "next/server";

import { projectContracts, readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { isUuid } from "@/server/onboarding/route-helpers";

/**
 * The contracts of one project that this person can see, for the header place bar's contract menu
 * (owner pick 9 Dec 2026). Only ids and state travel; the API decides which contracts are visible.
 */
export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!isUuid(projectId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const result = await projectContracts(handle, projectId);
  if (result.status === "unauthenticated") return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const contracts = result.status === "ready" ? result.contracts.map(({ id, state }) => ({ id, state })) : [];
  return NextResponse.json(
    { status: "ok", data: { contracts } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ projectId: string; tenderId: string }> };

/** Who may see the tender and which companies were invited (spec 360). */
export async function GET(request: Request, { params }: Context) {
  const { projectId, tenderId } = await params;
  if (!isUuid(projectId) || !isUuid(tenderId))
    return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/projects/${projectId}/tenders/${tenderId}/access`);
}

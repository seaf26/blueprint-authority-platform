import { NextResponse } from "next/server";

import { isUuid, sessionRead } from "@/server/onboarding/route-helpers";

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }): Promise<NextResponse> {
  const { projectId } = await params;
  if (!isUuid(projectId)) return NextResponse.json({ status: "failed", code: "PROJECT_NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/projects/${projectId}/design/disciplines/lead-candidates`);
}

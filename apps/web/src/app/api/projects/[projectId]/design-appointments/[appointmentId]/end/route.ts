import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string; appointmentId: string }> }) {
  const { projectId, appointmentId } = await params;
  if (!isUuid(projectId) || !isUuid(appointmentId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/projects/${projectId}/design-appointments/${appointmentId}/commands:end`);
}

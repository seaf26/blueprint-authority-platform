import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!isUuid(projectId)) return notFound();
  return sessionRead(request, `/api/v1/projects/${projectId}/design-appointments`);
}

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!isUuid(projectId)) return notFound();
  return sessionCommand(request, `/api/v1/projects/${projectId}/design-appointments`, {
    consultant_company_id: { check: isUuid },
  });
}

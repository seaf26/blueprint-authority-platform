import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  return sessionRead(request, `/api/v1/contracts/${contractId}/execution-appointments`);
}

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  return sessionCommand(request, `/api/v1/contracts/${contractId}/execution-appointments`, {
    consultant_company_id: { check: isUuid },
  });
}

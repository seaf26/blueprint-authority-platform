import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** The contract's Inspection and Test Plan: issued version, the consultant's draft, history (spec 341). */
export async function GET(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId) || new URL(request.url).search !== "") return notFound();
  return sessionRead(request, `/api/v1/contracts/${contractId}/site/itp`);
}

/** Start a draft plan (consultant site or resident engineer); the API checks the role. */
export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  return sessionCommand(request, `/api/v1/contracts/${contractId}/site/itp`);
}

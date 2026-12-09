import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
const FORM_TYPE = /^[a-z][a-z-]{1,59}$/;

/** Site forms on a contract that the caller may see; optional ?type= filter. */
export async function GET(request: Request, { params }: Context) {
  const { contractId } = await params;
  const url = new URL(request.url);
  const type = url.searchParams.get("type");
  if (
    !isUuid(contractId) ||
    [...url.searchParams.keys()].some((key) => key !== "type") ||
    (type !== null && !FORM_TYPE.test(type))
  ) {
    return notFound();
  }
  const query = type === null ? "" : `?type=${encodeURIComponent(type)}`;
  return sessionRead(request, `/api/v1/contracts/${contractId}/site/forms${query}`);
}

/** Start a draft form of a type; the API checks the caller's role on the contract. */
export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return notFound();
  return sessionCommand(request, `/api/v1/contracts/${contractId}/site/forms`, {
    formType: { check: (value) => typeof value === "string" && FORM_TYPE.test(value) },
  });
}

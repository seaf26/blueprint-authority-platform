import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string; formId: string }> };
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

export async function GET(request: Request, { params }: Context) {
  const { contractId, formId } = await params;
  if (!isUuid(contractId) || !isUuid(formId) || new URL(request.url).search !== "") return notFound();
  return sessionRead(request, `/api/v1/contracts/${contractId}/site/forms/${formId}`);
}

/** The draft's author saves its first part. The API checks every field against the form's definition. */
export async function PUT(request: Request, { params }: Context) {
  const { contractId, formId } = await params;
  if (!isUuid(contractId) || !isUuid(formId)) return notFound();
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/site/forms/${formId}`,
    {
      recordVersion: { check: (value) => Number.isInteger(value) && (value as number) >= 1 },
      content: { check: isObject },
    },
    "PUT",
  );
}

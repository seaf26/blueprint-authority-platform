import { NextResponse } from "next/server";

import { isObject, isUuid, isVersion, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ personId: string }> };

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** One person's record, for the HR Officer and the person (spec 368). */
export async function GET(request: Request, { params }: Context) {
  const { personId } = await params;
  return isUuid(personId) ? sessionRead(request, `/api/v1/company/people/${personId}`) : notFound();
}

/** The HR Officer changes the record (version-checked). */
export async function PUT(request: Request, { params }: Context) {
  const { personId } = await params;
  if (!isUuid(personId)) return notFound();
  return sessionCommand(
    request,
    `/api/v1/company/people/${personId}`,
    { person: { check: isObject }, recordVersion: { check: isVersion } },
    "PUT",
  );
}

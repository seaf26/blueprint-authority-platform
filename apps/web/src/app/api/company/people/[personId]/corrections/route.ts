import { NextResponse } from "next/server";

import { isText, isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ personId: string }> };

/** The person asks HR to correct something in their own record (spec 368). */
export async function POST(request: Request, { params }: Context) {
  const { personId } = await params;
  if (!isUuid(personId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/people/${personId}/corrections`, {
    message: { check: isText(1000) },
  });
}

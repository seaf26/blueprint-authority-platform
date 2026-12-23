import { NextResponse } from "next/server";

import { isObject, isUuid, isVersion, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ paperId: string }> };

/** The HR Officer corrects a paper's details (spec 368). */
export async function PUT(request: Request, { params }: Context) {
  const { paperId } = await params;
  if (!isUuid(paperId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/company/people-papers/${paperId}`,
    { paper: { check: isObject }, recordVersion: { check: isVersion } },
    "PUT",
  );
}

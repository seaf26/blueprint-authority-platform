import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ buildupId: string }> };

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Replace a price build-up (version-checked). */
export async function PUT(request: Request, { params }: Context) {
  const { buildupId } = await params;
  if (!isUuid(buildupId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/company/price-buildups/${buildupId}`,
    {
      buildup: { check: isObject },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
    },
    "PUT",
  );
}

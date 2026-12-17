import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

type Context = { params: Promise<{ categoryId: string }> };

/** Spec 359: rename a category or switch it on or off (version-checked). */
export async function PUT(request: Request, { params }: Context) {
  const { categoryId } = await params;
  if (!isUuid(categoryId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/company/work-categories/${categoryId}`,
    {
      category: { check: isObject },
      recordVersion: { check: (value: unknown) => Number.isInteger(value) && (value as number) >= 1 },
    },
    "PUT",
  );
}

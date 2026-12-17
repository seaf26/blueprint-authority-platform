import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ projectId: string }> };

const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

/** The project's BOQ sheets, without their lines (spec 358). */
export async function GET(request: Request, { params }: Context) {
  const { projectId } = await params;
  if (!isUuid(projectId)) return notFound();
  return sessionRead(request, `/api/v1/projects/${projectId}/boq-sheets`);
}

/** Start a BOQ sheet. */
export async function POST(request: Request, { params }: Context) {
  const { projectId } = await params;
  if (!isUuid(projectId)) return notFound();
  return sessionCommand(request, `/api/v1/projects/${projectId}/boq-sheets`, {
    sheet: { check: isObject },
    recordVersion: { check: (value: unknown) => value === 0 },
  });
}

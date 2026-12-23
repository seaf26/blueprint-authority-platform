import { NextResponse } from "next/server";

import { isUuid, sessionMultipartCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ personId: string }> };

const upTo = (max: number) => (value: string) => value.length <= max;

/** The HR Officer adds or replaces a paper: details, and one PDF or picture of 5 MB or less when there is one (spec 368). */
export async function POST(request: Request, { params }: Context) {
  const { personId } = await params;
  if (!isUuid(personId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionMultipartCommand(
    request,
    `/api/v1/company/people/${personId}/papers`,
    "file",
    5 * 1024 * 1024,
    {
      kind: (value) => /^[a-z-]{1,40}$/.test(value),
      title: upTo(120),
      number: upTo(60),
      valid_until: (value) => /^(\d{4}-\d{2}-\d{2})?$/.test(value),
      is_safety: (value) => value === "0" || value === "1",
      replaces_paper_id: (value) => value === "" || isUuid(value),
    },
    { fileOptional: true },
  );
}

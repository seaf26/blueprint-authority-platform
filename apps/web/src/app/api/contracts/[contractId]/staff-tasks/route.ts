import { NextResponse } from "next/server";

import { isUuid, sessionCommand, sessionRead } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ contractId: string }> };

const text = (max: number) => (value: unknown) => value === null || (typeof value === "string" && value.length <= max);
const date = (value: unknown) => value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
const link = (value: unknown) => {
  if (value === null) return true;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  const { label, href, ...rest } = value as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    typeof label === "string" &&
    label.length <= 200 &&
    typeof href === "string" &&
    href.length <= 500 &&
    href.startsWith("/dashboard/")
  );
};

/** Staff tasks on the contract's site (owner decision 11 Dec 2026). The API decides who sees and gives them. */
export async function GET(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionRead(request, `/api/v1/contracts/${contractId}/site/staff-tasks`);
}

export async function POST(request: Request, { params }: Context) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/contracts/${contractId}/site/staff-tasks`, {
    title: { check: (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 200 },
    notes: { check: text(4000), optional: true },
    dueDate: { check: date, optional: true },
    assigneeAccountId: { check: isUuid },
    link: { check: link, optional: true },
  });
}

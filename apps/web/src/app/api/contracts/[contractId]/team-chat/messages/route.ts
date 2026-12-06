import { NextResponse } from "next/server";

import { TEAM_CHAT_LINK_KINDS } from "@/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/chat/team-chat-records.mjs";
import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{3,128}$/;

const isLinkedRecord = (value: unknown) => {
  if (value === null) return true;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).every((key) => key === "kind" || key === "id") &&
    typeof record.kind === "string" &&
    (TEAM_CHAT_LINK_KINDS as readonly string[]).includes(record.kind) &&
    isUuid(record.id)
  );
};

/** Post a message. The browser sends one Idempotency-Key per message so a retry never posts it twice. */
export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!isUuid(contractId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  const key = request.headers.get("idempotency-key");
  if (!key || !IDEMPOTENCY_KEY.test(key)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  return sessionCommand(
    request,
    `/api/v1/contracts/${contractId}/team-chat/messages`,
    {
      body: { check: (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 8000 },
      linked_record: { check: isLinkedRecord, optional: true },
    },
    "POST",
    { "Idempotency-Key": key },
  );
}

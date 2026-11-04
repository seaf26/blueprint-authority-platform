import { NextResponse } from "next/server";

import {
  answerSiteRfi,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string; rfiId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, rfiId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!UUID.test(contractId) || !UUID.test(rfiId) || !body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = body as Record<string, unknown>;
  const expected = [
    "answer",
    "answerId",
    "attachmentFileVersionIds",
    "businessVersion",
    "commandId",
    "requiresReinspection",
  ];
  if (
    Object.keys(value).sort().join(",") !== expected.join(",") ||
    typeof value.commandId !== "string" ||
    !UUID.test(value.commandId) ||
    typeof value.answerId !== "string" ||
    !UUID.test(value.answerId) ||
    !Number.isSafeInteger(value.businessVersion) ||
    Number(value.businessVersion) < 1 ||
    typeof value.answer !== "string" ||
    !value.answer.trim() ||
    value.answer.length > 10000 ||
    typeof value.requiresReinspection !== "boolean" ||
    !Array.isArray(value.attachmentFileVersionIds) ||
    !value.attachmentFileVersionIds.every((id) => typeof id === "string" && UUID.test(id)) ||
    new Set(value.attachmentFileVersionIds).size !== value.attachmentFileVersionIds.length
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await answerSiteRfi(handle, {
    contractId,
    rfiId,
    commandId: value.commandId,
    answerId: value.answerId,
    businessVersion: Number(value.businessVersion),
    answer: value.answer,
    requiresReinspection: value.requiresReinspection,
    attachmentFileVersionIds: value.attachmentFileVersionIds,
  });
  const status =
    (
      {
        answered: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        conflict: 409,
        invalid: 422,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

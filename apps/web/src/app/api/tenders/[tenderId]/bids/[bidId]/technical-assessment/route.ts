import { NextResponse } from "next/server";

import {
  readCookie,
  recordTenderTechnicalAssessment,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ tenderId: string; bidId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, bidId } = await params;
  if (!UUID.test(tenderId) || !UUID.test(bidId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some(
      (key) => !["package_version", "configuration_version", "bid_version", "scores"].includes(key),
    ) ||
    !Number.isSafeInteger(input.package_version) ||
    !Number.isSafeInteger(input.configuration_version) ||
    !Number.isSafeInteger(input.bid_version) ||
    !Array.isArray(input.scores) ||
    !input.scores.length ||
    input.scores.some(
      (score) =>
        !score ||
        typeof score !== "object" ||
        Array.isArray(score) ||
        Object.keys(score).some(
          (key) => !["criterion_id", "score", "evidence_file_version_id", "rationale"].includes(key),
        ) ||
        typeof score.criterion_id !== "string" ||
        typeof score.score !== "number" ||
        !(
          score.evidence_file_version_id === null ||
          (typeof score.evidence_file_version_id === "string" && UUID.test(score.evidence_file_version_id))
        ) ||
        !(score.rationale === null || typeof score.rationale === "string"),
    )
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (!commandId || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordTenderTechnicalAssessment(handle, {
    tenderId,
    bidId,
    commandId,
    packageVersion: input.package_version as number,
    configurationVersion: input.configuration_version as number,
    bidVersion: input.bid_version as number,
    scores: input.scores as Array<{
      criterion_id: string;
      score: number;
      evidence_file_version_id: string | null;
      rationale: string | null;
    }>,
  });
  const status =
    {
      recorded: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

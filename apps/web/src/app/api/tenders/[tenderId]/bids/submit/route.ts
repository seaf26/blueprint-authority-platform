import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitSealedTenderBid,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ tenderId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId } = await params;
  if (!UUID.test(tenderId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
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
      (key) =>
        ![
          "expected_concurrency_version",
          "business_version",
          "package_version",
          "technical_file_version_id",
          "financial_envelope_id",
          "team_members",
        ].includes(key),
    ) ||
    !Number.isSafeInteger(input.expected_concurrency_version) ||
    (input.expected_concurrency_version as number) < 1 ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    !Number.isSafeInteger(input.package_version) ||
    (input.package_version as number) < 1 ||
    typeof input.technical_file_version_id !== "string" ||
    !UUID.test(input.technical_file_version_id) ||
    typeof input.financial_envelope_id !== "string" ||
    !UUID.test(input.financial_envelope_id) ||
    input.technical_file_version_id === input.financial_envelope_id ||
    (input.team_members !== undefined &&
      (!Array.isArray(input.team_members) ||
        input.team_members.some(
          (member) =>
            !member ||
            typeof member !== "object" ||
            Array.isArray(member) ||
            Object.keys(member).some(
              (key) => !["member_id", "name", "role", "cv_file_version_id", "cv_version"].includes(key),
            ) ||
            typeof member.member_id !== "string" ||
            !UUID.test(member.member_id) ||
            typeof member.name !== "string" ||
            !member.name.trim() ||
            typeof member.role !== "string" ||
            !member.role.trim() ||
            typeof member.cv_file_version_id !== "string" ||
            !UUID.test(member.cv_file_version_id) ||
            member.cv_version !== 1,
        )))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (typeof commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await submitSealedTenderBid(handle, {
    tenderId,
    commandId,
    expectedConcurrencyVersion: input.expected_concurrency_version as number,
    businessVersion: input.business_version as number,
    packageVersion: input.package_version as number,
    technicalFileVersionId: input.technical_file_version_id,
    financialEnvelopeId: input.financial_envelope_id,
    teamMembers: (input.team_members ?? []) as Array<{
      member_id: string;
      name: string;
      role: string;
      cv_file_version_id: string;
      cv_version: 1;
    }>,
  });
  const status =
    {
      submitted: 202,
      "addenda-unacknowledged": 422,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

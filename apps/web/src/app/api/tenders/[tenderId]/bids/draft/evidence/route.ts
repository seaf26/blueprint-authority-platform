import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadSealedTenderBidEvidence,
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
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const envelope = form.get("envelope");
  const file = form.get("file");
  const memberId = form.get("member_id");
  const name = form.get("name");
  const role = form.get("role");
  const bidId = form.get("bid_id");
  if (
    [...form.keys()].some((key) => !["envelope", "file", "member_id", "name", "role", "bid_id"].includes(key)) ||
    (envelope !== "technical" && envelope !== "financial" && envelope !== "team_cv" && envelope !== "revision_technical" && envelope !== "revision_financial") ||
    !(file instanceof Blob) ||
    file.size === 0 ||
    (envelope === "team_cv" &&
      (typeof memberId !== "string" ||
        !UUID.test(memberId) ||
        typeof name !== "string" ||
        !name.trim() ||
        typeof role !== "string" ||
        !role.trim())) ||
    (envelope !== "team_cv" && [...form.keys()].some((key) => ["member_id", "name", "role"].includes(key))) ||
    ((envelope === "revision_technical" || envelope === "revision_financial") && (typeof bidId !== "string" || !UUID.test(bidId))) ||
    (envelope !== "revision_technical" && envelope !== "revision_financial" && [...form.keys()].includes("bid_id"))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const commandId = request.headers.get("Idempotency-Key");
  if (typeof commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(commandId))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadSealedTenderBidEvidence(handle, {
    tenderId,
    commandId,
    envelope,
    file,
    ...(envelope === "team_cv" ? { memberId: memberId as string, name: name as string, role: role as string } : {}),
    ...(envelope === "revision_technical" || envelope === "revision_financial" ? { bidId: bidId as string } : {}),
  });
  const status =
    {
      uploaded: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";
import {
  recordSavedOnSite,
  SAVED_ON_SITE_RECORD_TYPES,
  type SavedOnSiteRecordType,
} from "@/server/auth/site-saved-on-site";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const STATUS = {
  unauthenticated: 401,
  denied: 403,
  inaccessible: 404,
  invalid: 422,
  conflict: 409,
  unavailable: 502,
} as const;
type Params = { params: Promise<{ contractId: string; recordType: string; recordId: string }> };

/** Spec 347 phase 5: the phone's outbox says when this sent record was saved on site. */
export async function POST(request: Request, { params }: Params) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, recordType, recordId } = await params;
  if (
    !UUID.test(contractId) ||
    !UUID.test(recordId) ||
    !SAVED_ON_SITE_RECORD_TYPES.includes(recordType as SavedOnSiteRecordType)
  )
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const savedOnSiteAt = body?.savedOnSiteAt;
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).length !== 1 ||
    typeof savedOnSiteAt !== "string" ||
    !ISO_UTC.test(savedOnSiteAt)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await recordSavedOnSite(
    handle,
    contractId,
    recordType as SavedOnSiteRecordType,
    recordId,
    savedOnSiteAt,
  );
  if (result.status !== "ready") return NextResponse.json({ status: result.status }, { status: STATUS[result.status] });
  return NextResponse.json({ status: "ready", savedOnSiteAt: result.savedOnSiteAt }, { status: 201 });
}

import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import {
  listSavedOnSite,
  SAVED_ON_SITE_RECORD_TYPES,
  type SavedOnSiteRecordType,
} from "@/server/auth/site-saved-on-site";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as const;
type Params = { params: Promise<{ contractId: string }> };

/** Spec 347 phase 5: "saved on site at" times among up to 100 records of one type on this contract. */
export async function GET(request: Request, { params }: Params) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  const search = new URL(request.url).searchParams;
  const recordType = search.get("recordType") ?? "";
  const ids = (search.get("ids") ?? "").split(",").filter(Boolean);
  if (
    !UUID.test(contractId) ||
    !SAVED_ON_SITE_RECORD_TYPES.includes(recordType as SavedOnSiteRecordType) ||
    ids.length === 0 ||
    ids.length > 100 ||
    !ids.every((id) => UUID.test(id))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await listSavedOnSite(handle, contractId, recordType as SavedOnSiteRecordType, ids);
  if (result.status !== "ready") return NextResponse.json({ status: result.status }, { status: STATUS[result.status] });
  return NextResponse.json(
    { status: "ready", items: result.items },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

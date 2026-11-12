import { NextResponse } from "next/server";

import {
  configureDraftContractSiteInspectionSla,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const expectedKeys = [
    "commandId",
    "expectedContractBusinessVersion",
    "expectedContractRecordVersion",
    "standardHours",
    "complexHours",
    "workItems",
  ];
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).sort().join(",") !== [...expectedKeys].sort().join(",") ||
    typeof (body as { commandId?: unknown }).commandId !== "string" ||
    !Number.isSafeInteger((body as { expectedContractBusinessVersion?: unknown }).expectedContractBusinessVersion) ||
    !Number.isSafeInteger((body as { expectedContractRecordVersion?: unknown }).expectedContractRecordVersion) ||
    !Number.isFinite((body as { standardHours?: unknown }).standardHours) ||
    !Number.isFinite((body as { complexHours?: unknown }).complexHours) ||
    !Array.isArray((body as { workItems?: unknown }).workItems)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const workItems = (body as { workItems: unknown[] }).workItems;
  if (
    workItems.length === 0 ||
    !workItems.every(
      (item) =>
        item &&
        typeof item === "object" &&
        Object.keys(item).sort().join(",") === "inspectionClass,workItemId" &&
        UUID.test((item as { workItemId?: string }).workItemId ?? "") &&
        ["standard", "complex"].includes((item as { inspectionClass?: string }).inspectionClass ?? ""),
    )
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await configureDraftContractSiteInspectionSla(handle, {
    contractId,
    commandId: (body as { commandId: string }).commandId,
    expectedContractBusinessVersion: (body as { expectedContractBusinessVersion: number })
      .expectedContractBusinessVersion,
    expectedContractRecordVersion: (body as { expectedContractRecordVersion: number }).expectedContractRecordVersion,
    standardHours: (body as { standardHours: number }).standardHours,
    complexHours: (body as { complexHours: number }).complexHours,
    workItems: workItems as Array<{ workItemId: string; inspectionClass: "standard" | "complex" }>,
  });
  const status =
    {
      configured: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

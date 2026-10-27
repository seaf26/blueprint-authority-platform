import { NextResponse } from "next/server";

import {
  createContractSiteHandover,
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
  const fields = [
    "commandId",
    "expectedContractRecordVersion",
    "contractBusinessVersion",
    "inspectionDate",
    "effectiveDate",
    "siteConditions",
    "constraints",
    "observations",
    "designatedOwnerProjectManagerId",
    "designatedContractorSiteManagerId",
  ];
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).sort().join(",") !== [...fields].sort().join(",") ||
    !UUID.test((body as { commandId?: string }).commandId ?? "") ||
    !Number.isSafeInteger((body as { expectedContractRecordVersion?: number }).expectedContractRecordVersion) ||
    !Number.isSafeInteger((body as { contractBusinessVersion?: number }).contractBusinessVersion) ||
    !["designatedOwnerProjectManagerId", "designatedContractorSiteManagerId"].every((key) =>
      UUID.test((body as Record<string, string>)[key] ?? ""),
    ) ||
    !["inspectionDate", "effectiveDate", "siteConditions", "constraints", "observations"].every(
      (key) => typeof (body as Record<string, unknown>)[key] === "string",
    )
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await createContractSiteHandover(handle, {
    contractId,
    ...(body as {
      commandId: string;
      expectedContractRecordVersion: number;
      contractBusinessVersion: number;
      inspectionDate: string;
      effectiveDate: string;
      siteConditions: string;
      constraints: string;
      observations: string;
      designatedOwnerProjectManagerId: string;
      designatedContractorSiteManagerId: string;
    }),
  });
  const status =
    {
      created: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

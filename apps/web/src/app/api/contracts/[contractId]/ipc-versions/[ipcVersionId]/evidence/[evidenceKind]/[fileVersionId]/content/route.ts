import { NextResponse } from "next/server";

import { downloadIpcPaymentEvidence, headIpcPaymentEvidence, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; ipcVersionId: string; evidenceKind: string; fileVersionId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, ipcVersionId, evidenceKind, fileVersionId } = await params;
  if (![contractId, ipcVersionId, fileVersionId].every((value) => UUID.test(value)) ||
      !["approved-payable", "payment-transfer"].includes(evidenceKind))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const kind = evidenceKind as "approved-payable" | "payment-transfer";
  const result = await downloadIpcPaymentEvidence(handle, contractId, ipcVersionId, kind, fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  const contentType = result.response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const disposition = result.response.headers.get("content-disposition");
  const length = result.response.headers.get("content-length");
  if (!contentType || !["application/pdf", "image/jpeg", "image/png"].includes(contentType) ||
      !disposition?.startsWith("inline;") || !length || !/^\d+$/.test(length))
    return NextResponse.json({ status: "unavailable" }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  return new Response(result.response.body, { status: 200, headers: {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": disposition,
    "Content-Length": length,
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  } });
}

export async function HEAD(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return new Response(null, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const { contractId, ipcVersionId, evidenceKind, fileVersionId } = await params;
  if (![contractId, ipcVersionId, fileVersionId].every((value) => UUID.test(value)) ||
      !["approved-payable", "payment-transfer"].includes(evidenceKind))
    return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const result = await headIpcPaymentEvidence(
    handle, contractId, ipcVersionId, evidenceKind as "approved-payable" | "payment-transfer", fileVersionId,
  );
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  const contentType = result.response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const disposition = result.response.headers.get("content-disposition");
  const length = result.response.headers.get("content-length");
  if (!contentType || !["application/pdf", "image/jpeg", "image/png"].includes(contentType) ||
      !disposition?.startsWith("inline;") || /[\r\n]/.test(disposition) || !length || !/^\d+$/.test(length) ||
      !Number.isSafeInteger(Number(length)) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff")
    return new Response(null, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  return new Response(null, { status: 200, headers: {
    "Content-Type": contentType,
    "Content-Disposition": disposition,
    "Content-Length": length,
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  } });
}

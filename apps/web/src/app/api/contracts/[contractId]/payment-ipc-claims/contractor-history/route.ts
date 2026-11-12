import { NextResponse } from "next/server";

import { paymentIpcClaimHistory, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const rawPage = new URL(request.url).searchParams.get("page") ?? "1";
  if (!/^[1-9]\d{0,6}$/.test(rawPage) || Number(rawPage) > 1_000_000) return NextResponse.json({ status: "invalid" }, { status: 400 });
  const result = await paymentIpcClaimHistory(handle, contractId, Number(rawPage));
  const status = ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, invalid: 400, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

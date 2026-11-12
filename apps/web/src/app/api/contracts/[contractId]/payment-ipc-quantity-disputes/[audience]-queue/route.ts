import { NextResponse } from "next/server";
import { actorIpcQuantityDisputes, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; audience: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, audience } = await params;
  if (!UUID.test(contractId) || !["contractor", "re"].includes(audience)) return NextResponse.json({ status: "denied" }, { status: 404 });
  const result = await actorIpcQuantityDisputes(handle, contractId, audience as "contractor" | "re");
  const status = ({ ready: 200, denied: 404, unauthenticated: 401, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

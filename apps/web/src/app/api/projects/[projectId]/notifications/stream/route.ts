import { NextResponse } from "next/server";

import { projectNotificationStream, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  const { projectId } = await params;
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const upstream = await projectNotificationStream(handle, projectId);
  if (!upstream?.body) return NextResponse.json({ status: "unavailable" }, { status: 502 });
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

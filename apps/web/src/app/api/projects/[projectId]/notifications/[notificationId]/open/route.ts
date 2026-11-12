import { NextResponse } from "next/server";

import { openProjectNotification, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string; notificationId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.redirect(new URL("/auth/v2/login", request.url), { status: 303, headers: { "Cache-Control": "private, no-store" } });
  const { projectId, notificationId } = await params;
  if (!UUID.test(projectId) || !UUID.test(notificationId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const result = await openProjectNotification(handle, projectId, notificationId);
  if (result.status === "unauthenticated") return NextResponse.redirect(new URL("/auth/v2/login", request.url), { status: 303, headers: { "Cache-Control": "private, no-store" } });
  if (result.status !== "ready")
    return NextResponse.json({ status: result.status }, { status: result.status === "inaccessible" ? 404 : 502, headers: { "Cache-Control": "private, no-store" } });
  return NextResponse.redirect(new URL(result.item.targetPath, request.url), { status: 303, headers: { "Cache-Control": "private, no-store" } });
}

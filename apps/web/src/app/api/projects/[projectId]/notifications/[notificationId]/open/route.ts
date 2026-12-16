import { NextResponse } from "next/server";

import { openProjectNotification, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

// Behind the live proxy, request.url carries the server's own address (0.0.0.0:3000),
// so a redirect built from it leaves the site. A path-only Location stays on the
// address the person is using.
function seeOther(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });
}

function sameSitePath(path: string) {
  return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") ? path : "/dashboard";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string; notificationId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return seeOther("/auth/v2/login");
  const { projectId, notificationId } = await params;
  if (!UUID.test(projectId) || !UUID.test(notificationId))
    return NextResponse.json(
      { status: "inaccessible" },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    );
  const result = await openProjectNotification(handle, projectId, notificationId);
  if (result.status === "unauthenticated") return seeOther("/auth/v2/login");
  if (result.status !== "ready")
    return NextResponse.json(
      { status: result.status },
      { status: result.status === "inaccessible" ? 404 : 502, headers: { "Cache-Control": "private, no-store" } },
    );
  return seeOther(sameSitePath(result.item.targetPath));
}

import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  uploadSiteTeamMemberCv,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; memberId: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, memberId } = await params;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  const file = form.get("file");
  const teamVersion = Number(form.get("teamVersion"));
  const commandId = form.get("commandId");
  if (
    !UUID.test(contractId) ||
    !UUID.test(memberId) ||
    !(file instanceof File) ||
    !Number.isSafeInteger(teamVersion) ||
    teamVersion < 1 ||
    typeof commandId !== "string" ||
    !UUID.test(commandId) ||
    [...form.keys()].some((key) => !["file", "teamVersion", "commandId"].includes(key))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await uploadSiteTeamMemberCv(handle, { contractId, memberId, teamVersion, commandId, file });
  const status =
    (
      {
        uploaded: 201,
        unauthenticated: 401,
        denied: 403,
        inaccessible: 404,
        invalid: 422,
        conflict: 409,
        unavailable: 502,
      } as Record<string, number>
    )[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitProjectDesignCommentCommand,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(["respond", "resolve", "close", "dispute"]);
type Action = "respond" | "resolve" | "close" | "dispute";
type RouteContext = { params: Promise<{ projectId: string; commentId: string; action: string }> };

function responseFor(result: { status: string; [key: string]: unknown }): NextResponse {
  const status =
    {
      submitted: 201,
      unauthenticated: 401,
      denied: 403,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  }
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, commentId, action: rawAction } = await params;
  if (!UUID.test(projectId) || !UUID.test(commentId) || !ACTIONS.has(rawAction)) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const input = body as Record<string, unknown>;
  const action = rawAction as Action;
  const commonKeys = ["command_id", "expected_record_version", "expected_business_version"];
  const fieldsByAction: Record<Action, string[]> = {
    respond: ["text", "correcting_revision_id"],
    resolve: ["file_version_ids"],
    close: [],
    dispute: ["explanation"],
  };
  const allowedKeys = [...commonKeys, ...fieldsByAction[action]];
  const correctingRevisionId = input.correcting_revision_id;
  const fileVersionIds = input.file_version_ids;
  if (
    Object.keys(input).some((key) => !allowedKeys.includes(key)) ||
    typeof input.command_id !== "string" ||
    !UUID.test(input.command_id) ||
    !Number.isSafeInteger(input.expected_record_version) ||
    (input.expected_record_version as number) < 1 ||
    !Number.isSafeInteger(input.expected_business_version) ||
    (input.expected_business_version as number) < 1 ||
    (action === "respond" &&
      (typeof input.text !== "string" ||
        input.text.trim().length === 0 ||
        input.text.length > 10000 ||
        !(
          correctingRevisionId === undefined ||
          correctingRevisionId === null ||
          (typeof correctingRevisionId === "string" && UUID.test(correctingRevisionId))
        ))) ||
    (action === "resolve" &&
      (!Array.isArray(fileVersionIds) ||
        fileVersionIds.length !== 1 ||
        fileVersionIds.some((id) => typeof id !== "string" || !UUID.test(id)))) ||
    (action === "dispute" &&
      (typeof input.explanation !== "string" ||
        input.explanation.trim().length === 0 ||
        input.explanation.length > 10000))
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(
    await submitProjectDesignCommentCommand(sessionHandle, {
      projectId,
      commentId,
      action,
      commandId: input.command_id,
      expectedRecordVersion: input.expected_record_version as number,
      expectedBusinessVersion: input.expected_business_version as number,
      ...(action === "respond"
        ? { text: input.text as string, correctingRevisionId: correctingRevisionId as string | null | undefined }
        : {}),
      ...(action === "resolve" ? { fileVersionIds: fileVersionIds as string[] } : {}),
      ...(action === "dispute" ? { explanation: input.explanation as string } : {}),
    }),
  );
}
